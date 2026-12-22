// Everything a visitor can see without signing in.
import { Hono } from 'hono';
import { z } from 'zod';
import { POLICIES } from '../../shared/constants.ts';
import type { DishHit, Review } from '../../shared/types.ts';
import type { AppContext } from '../context.ts';
import { notFound } from '../lib/errors.ts';
import { idParam, readQuery } from '../lib/validate.ts';
import { toCoupon, type CouponRow } from '../services/coupons.ts';
import { hiddenRestaurantIds, viewerCustomerId, visibleTo } from '../services/hiddenRestaurants.ts';
import { getMenu } from '../services/menu.ts';
import { toDetail, toSummary, type RestaurantRow } from '../services/restaurants.ts';
import { getSettings, toPublicSettings } from '../services/settings.ts';
import { getPreferences, matchRestaurants, mealSuggestion } from '../services/suggestions.ts';
import { iso, likePattern } from '../services/util.ts';

export const publicRoutes = new Hono<AppContext>();

publicRoutes.get('/health', async (c) => {
  await c.var.db.query('SELECT 1 FROM users LIMIT 1');
  return c.json({ ok: true });
});

publicRoutes.get('/config', async (c) => {
  const settings = await getSettings(c.var.db);
  const policies = POLICIES.filter((p) => settings[p.field]).map((p) => p.slug);
  const { demoAccounts, isProduction, push, sms } = c.var.env;
  return c.json({
    settings: toPublicSettings(settings),
    demoAccounts,
    demoOnLiveSite: Boolean(demoAccounts && isProduction),
    policies,
    smsReady: Boolean(sms),
    pushPublicKey: push?.publicKey ?? null,
  });
});

/** What to eat now: dishes for the current meal, matched to the customer's tastes when signed in. */
publicRoutes.get('/suggestions', async (c) => {
  const settings = await getSettings(c.var.db);
  const user = c.var.user;
  const prefs = user?.role === 'customer' ? await getPreferences(c.var.db, user.id) : null;
  const suggestion = await mealSuggestion(c.var.db, {
    at: new Date(),
    timeZone: settings.timezone,
    prefs,
    name: user?.role === 'customer' ? user.name : undefined,
    customerId: viewerCustomerId(user),
    language: user?.role === 'customer' ? user.language : 'en',
  });
  return c.json({ suggestion, personal: Boolean(prefs) });
});

publicRoutes.get('/policies/:slug', async (c) => {
  const policy = POLICIES.find((p) => p.slug === c.req.param('slug'));
  const text = policy ? (await getSettings(c.var.db))[policy.field] : '';
  if (!policy || !text) throw notFound('Page');
  return c.json({ title: policy.title, text });
});

const SORTS = {
  relevance: 'r.rating_avg DESC, r.rating_count DESC',
  rating: 'r.rating_avg DESC, r.rating_count DESC',
  delivery_time: 'r.delivery_minutes ASC',
  cost_low: 'r.cost_for_two ASC',
  cost_high: 'r.cost_for_two DESC',
} as const;

const searchSchema = z.object({
  q: z.string().trim().max(60).default(''),
  cuisine: z.string().trim().max(30).default(''),
  veg: z.enum(['0', '1']).default('0'),
  rating: z.coerce.number().min(0).max(5).default(0),
  fast: z.enum(['0', '1']).default('0'),
  sort: z.enum(['relevance', 'rating', 'delivery_time', 'cost_low', 'cost_high']).default('relevance'),
});

publicRoutes.get('/restaurants', async (c) => {
  const query = readQuery(c, searchSchema);
  const like = likePattern(query.q);
  const customerId = viewerCustomerId(c.var.user);
  const rows = await c.var.db.query<RestaurantRow>(
    `SELECT r.* FROM restaurants r
     WHERE r.status = 'active'
       AND ($1 = '' OR r.name ILIKE $2 OR array_to_string(r.cuisines, ' ') ILIKE $2
            OR EXISTS (SELECT 1 FROM menu_items m WHERE m.restaurant_id = r.id AND m.is_available AND m.name ILIKE $2))
       AND ($3 = '' OR $3 = ANY(r.cuisines))
       AND ($4 = '0' OR r.is_pure_veg)
       AND r.rating_avg >= $5::float8
       AND ($6 = '0' OR r.delivery_minutes <= 30)
       AND ${visibleTo('$7::int')}
     ORDER BY r.is_open DESC, ${SORTS[query.sort]}, r.id
     LIMIT 200`,
    [query.q, like, query.cuisine, query.veg, query.rating, query.fast, customerId],
  );

  // For a customer who told us their tastes, kitchens that match come first. All others still follow.
  const prefs = customerId && query.sort === 'relevance' ? await getPreferences(c.var.db, customerId) : null;
  const matches = prefs ? await matchRestaurants(c.var.db, prefs, customerId) : new Map<number, number>();
  const points = (row: RestaurantRow) => matches.get(row.id) ?? 0;
  if (prefs) rows.sort((a, b) => Number(b.is_open) - Number(a.is_open) || points(b) - points(a)); // keeps the rating order for ties

  let dishes: DishHit[] = [];
  if (query.q.length >= 2) {
    dishes = await c.var.db.query<DishHit>(
      `SELECT m.id AS "itemId", m.name, m.price, m.is_veg AS "isVeg", r.slug AS "restaurantSlug", r.name AS "restaurantName",
         m.image_url AS "imageUrl", array_prepend(mc.name, r.cuisines) AS "artHints"
       FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id JOIN menu_categories mc ON mc.id = m.category_id
       WHERE r.status = 'active' AND m.is_available AND m.name ILIKE $1 AND ($2 = '0' OR m.is_veg) AND ${visibleTo('$3::int')}
       ORDER BY r.is_open DESC, m.is_bestseller DESC, r.rating_avg DESC, m.id
       LIMIT 12`,
      [like, query.veg, customerId],
    );
  }

  const cuisines = await c.var.db.query<{ cuisine: string }>(
    `SELECT cuisine FROM (SELECT unnest(r.cuisines) AS cuisine FROM restaurants r WHERE r.status = 'active' AND ${visibleTo('$1::int')}) c
     GROUP BY cuisine ORDER BY COUNT(*) DESC, cuisine LIMIT 30`,
    [customerId],
  );

  return c.json({ restaurants: rows.map((row) => ({ ...toSummary(row), ...(points(row) > 0 ? { forYou: true } : {}) })), dishes, cuisines: cuisines.map((row) => row.cuisine) });
});

publicRoutes.get('/restaurants/:key', async (c) => {
  const key = c.req.param('key');
  const byId = /^\d{1,9}$/.test(key);
  const [row] = await c.var.db.query<RestaurantRow>(`SELECT * FROM restaurants WHERE ${byId ? 'id' : 'slug'} = $1`, [
    byId ? Number(key) : key,
  ]);
  const user = c.var.user;
  const canPreview = user && (user.role === 'admin' || user.role === 'owner' || user.id === row?.owner_user_id);
  if (!row || (row.status !== 'active' && !canPreview)) throw notFound('Restaurant');
  if (user?.role === 'customer' && (await hiddenRestaurantIds(c.var.db, user.id)).includes(row.id)) throw notFound('Restaurant');
  return c.json({ restaurant: toDetail(row, await getMenu(c.var.db, row.id)) });
});

publicRoutes.get('/restaurants/:id/reviews', async (c) => {
  const restaurantId = idParam(c);
  const rows = await c.var.db.query<{ id: number; order_id: number; rating: number; comment: string; name: string; created_at: Date }>(
    `SELECT v.id, v.order_id, v.rating, v.comment, u.name, v.created_at
     FROM reviews v JOIN users u ON u.id = v.customer_id
     WHERE v.restaurant_id = $1 AND NOT v.is_hidden
     ORDER BY v.id DESC LIMIT 20`,
    [restaurantId],
  );
  const reviews: Review[] = rows.map((row) => ({
    id: row.id,
    orderId: 0,
    rating: row.rating,
    riderRating: null,
    comment: row.comment,
    customerName: row.name.split(' ')[0] ?? 'Customer', // first name only, for privacy
    createdAt: iso(row.created_at)!,
  }));
  return c.json({ reviews });
});

publicRoutes.get('/coupons', async (c) => {
  const { restaurantId } = readQuery(c, z.object({ restaurantId: z.coerce.number().int().min(0).max(2_147_483_647).default(0) }));
  const rows = await c.var.db.query<CouponRow>(
    `SELECT * FROM coupons
     WHERE is_active AND starts_at <= now() AND (ends_at IS NULL OR ends_at >= now())
       AND (restaurant_id IS NULL OR restaurant_id = $1)
     ORDER BY min_order, id LIMIT 20`,
    [restaurantId],
  );
  return c.json({ coupons: rows.map(toCoupon) });
});

publicRoutes.get('/images/:id', async (c) => {
  const [image] = await c.var.db.query<{ content_type: string; data: Uint8Array }>('SELECT content_type, data FROM images WHERE id = $1', [
    idParam(c),
  ]);
  if (!image) throw notFound('Image');
  // Images never change (a new upload gets a new id), so they can be cached forever.
  return c.body(new Uint8Array(image.data), 200, {
    'Content-Type': image.content_type,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Netlify-CDN-Cache-Control': 'public, max-age=31536000, immutable, durable',
  });
});
