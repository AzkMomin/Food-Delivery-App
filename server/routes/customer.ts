// Signed-in customers: addresses, favourites, checkout, orders and reviews.
import { Hono } from 'hono';
import { z } from 'zod';
import { ALERT_MEALS, LIMITS, type MealId } from '../../shared/constants.ts';
import type { Address, CustomerPreferences, Quote } from '../../shared/types.ts';
import type { AppContext } from '../context.ts';
import type { Queryable } from '../db/types.ts';
import { conflict, HttpError, notFound } from '../lib/errors.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { idParam, readJson, readQuery, zDiet, zId, zLat, zLng, zName, zOptionalText, zPhone, zPincode, zTastes, zText } from '../lib/validate.ts';
import { currentUser, requireRole } from '../middleware/auth.ts';
import { visibleTo } from '../services/hiddenRestaurants.ts';
import { changeOrderStatus, createOrder, createOrderSchema, getOrderDetail, listOrders, type Viewer } from '../services/orders.ts';
import { ringRestaurant } from '../services/orderNotices.ts';
import { cartLinesSchema, deliveryProblem, priceCart } from '../services/pricing.ts';
import { findRestaurant, toSummary, type RestaurantRow } from '../services/restaurants.ts';
import { updateRestaurantRating } from '../services/reviews.ts';
import { sendPush } from '../services/push.ts';
import { rewardsOf, useReferralCode } from '../services/rewards.ts';
import { getSettings, outsideServiceArea } from '../services/settings.ts';
import { getPreferences, localDay, mealById, mealSuggestion, notificationFor } from '../services/suggestions.ts';

export const customerRoutes = new Hono<AppContext>();
customerRoutes.use('*', requireRole('customer'));

const addressSchema = z.object({
  label: zText('Label', 30),
  recipientName: zName,
  phone: zPhone,
  line1: zText('Flat / house and building', 120),
  line2: zOptionalText('Area / street', 120),
  landmark: zOptionalText('Landmark', 80),
  city: zText('City', 60),
  pincode: zPincode,
  lat: zLat,
  lng: zLng,
});

const ADDRESS_COLUMNS = `id, label, recipient_name AS "recipientName", phone, line1, line2, landmark, city, pincode, lat, lng`;

customerRoutes.get('/addresses', async (c) => {
  const addresses = await c.var.db.query<Address>(`SELECT ${ADDRESS_COLUMNS} FROM addresses WHERE user_id = $1 ORDER BY id DESC`, [
    currentUser(c).id,
  ]);
  return c.json({ addresses });
});

/** Delivery addresses must be pinned inside the delivery area. */
async function checkAddressArea(db: Queryable, a: { lat: number | null; lng: number | null }) {
  const problem = outsideServiceArea(await getSettings(db), a, 'This pin');
  if (problem) throw new HttpError(400, 'validation_failed', problem, [{ field: 'lat', message: problem }]);
}

customerRoutes.post('/addresses', async (c) => {
  const user = currentUser(c);
  const a = await readJson(c, addressSchema);
  await checkAddressArea(c.var.db, a);
  const [count] = await c.var.db.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM addresses WHERE user_id = $1', [user.id]);
  if (count!.count >= LIMITS.maxAddresses) throw conflict(`You can save up to ${LIMITS.maxAddresses} addresses. Delete one first.`);
  const [address] = await c.var.db.query<Address>(
    `INSERT INTO addresses (user_id, label, recipient_name, phone, line1, line2, landmark, city, pincode, lat, lng)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${ADDRESS_COLUMNS}`,
    [user.id, a.label, a.recipientName, a.phone, a.line1, a.line2, a.landmark, a.city, a.pincode, a.lat, a.lng],
  );
  return c.json({ address }, 201);
});

customerRoutes.put('/addresses/:id', async (c) => {
  const a = await readJson(c, addressSchema);
  await checkAddressArea(c.var.db, a);
  const [address] = await c.var.db.query<Address>(
    `UPDATE addresses SET label=$3, recipient_name=$4, phone=$5, line1=$6, line2=$7, landmark=$8, city=$9, pincode=$10, lat=$11, lng=$12
     WHERE id = $1 AND user_id = $2 RETURNING ${ADDRESS_COLUMNS}`,
    [idParam(c), currentUser(c).id, a.label, a.recipientName, a.phone, a.line1, a.line2, a.landmark, a.city, a.pincode, a.lat, a.lng],
  );
  if (!address) throw notFound('Address');
  return c.json({ address });
});

customerRoutes.delete('/addresses/:id', async (c) => {
  const [row] = await c.var.db.query('DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING id', [idParam(c), currentUser(c).id]);
  if (!row) throw notFound('Address');
  return c.json({ ok: true });
});

customerRoutes.get('/favorites', async (c) => {
  const rows = await c.var.db.query<RestaurantRow>(
    `SELECT r.* FROM favorites f JOIN restaurants r ON r.id = f.restaurant_id
     WHERE f.user_id = $1 AND r.status = 'active' AND ${visibleTo('$1')} ORDER BY r.name`,
    [currentUser(c).id],
  );
  return c.json({ restaurants: rows.map(toSummary) });
});

customerRoutes.put('/favorites/:id', async (c) => {
  const restaurant = await findRestaurant(c.var.db, idParam(c));
  await c.var.db.query('INSERT INTO favorites (user_id, restaurant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [currentUser(c).id, restaurant.id]);
  return c.json({ ok: true });
});

customerRoutes.delete('/favorites/:id', async (c) => {
  await c.var.db.query('DELETE FROM favorites WHERE user_id = $1 AND restaurant_id = $2', [currentUser(c).id, idParam(c)]);
  return c.json({ ok: true });
});

/** Price a cart without placing the order. */
customerRoutes.post('/quote', async (c) => {
  const user = currentUser(c);
  const input = await readJson(
    c,
    z.object({
      restaurantId: zId,
      lines: cartLinesSchema,
      couponCode: z.string().trim().max(20).nullable().default(null),
      addressId: zId.nullable().default(null),
      usePoints: z.boolean().default(false),
    }),
  );
  if (input.couponCode) await rateLimit(c.var.db, `coupon:${user.id}`, 60, 600);
  const settings = await getSettings(c.var.db);
  const cart = await priceCart(c.var.db, { ...input, customerId: user.id, settings });

  let problem: string | null = null;
  if (input.addressId) {
    const [address] = await c.var.db.query<Address>(`SELECT ${ADDRESS_COLUMNS} FROM addresses WHERE id = $1 AND user_id = $2`, [
      input.addressId,
      user.id,
    ]);
    if (!address) throw notFound('Address');
    problem = deliveryProblem(settings, cart.restaurant, address);
  }

  const quote: Quote = {
    ...cart.bill,
    lines: cart.lines,
    couponCode: cart.couponCode,
    couponMessage: cart.couponMessage,
    pointsBalance: cart.pointsBalance,
    pointsUsable: cart.pointsUsable,
    minOrder: cart.restaurant.min_order,
    restaurantOpen: cart.restaurant.is_open,
    acceptingOrders: settings.acceptingOrders,
    deliveryProblem: problem,
  };
  return c.json({ quote });
});

const viewerFor = (userId: number): Viewer => ({ id: userId, role: 'customer', restaurantId: null });

customerRoutes.post('/orders', async (c) => {
  const user = currentUser(c);
  const input = await readJson(c, createOrderSchema);
  const { orderId, created } = await createOrder(c.var.db, user, input);
  if (created) await ringRestaurant(c.var.db, c.var.env, orderId);
  const order = await getOrderDetail(c.var.db, orderId, viewerFor(user.id));
  return c.json({ order }, created ? 201 : 200);
});

customerRoutes.get('/orders', async (c) => {
  const { page } = readQuery(c, z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) }));
  const result = await listOrders(c.var.db, {
    where: 'o.customer_id = $1',
    params: [currentUser(c).id],
    limit: 20,
    offset: (page - 1) * 20,
    amount: 'total',
  });
  return c.json(result);
});

customerRoutes.get('/orders/:id', async (c) => {
  const order = await getOrderDetail(c.var.db, idParam(c), viewerFor(currentUser(c).id));
  return c.json({ order });
});

customerRoutes.post('/orders/:id/cancel', async (c) => {
  const viewer = viewerFor(currentUser(c).id);
  const orderId = idParam(c);
  await changeOrderStatus(c.var.db, { orderId, to: 'cancelled', viewer });
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewer) });
});

/** The customer types the rider's code, when the rider cannot type the customer's delivery code. */
customerRoutes.post('/orders/:id/confirm-delivery', async (c) => {
  const viewer = viewerFor(currentUser(c).id);
  const orderId = idParam(c);
  const { code } = await readJson(
    c,
    z.object({
      code: z
        .string()
        .trim()
        .regex(/^\d{4}$/, "Enter the rider's 4-digit code"),
    }),
  );
  await changeOrderStatus(c.var.db, { orderId, to: 'delivered', viewer, code });
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewer) });
});

customerRoutes.post('/orders/:id/review', async (c) => {
  const user = currentUser(c);
  const orderId = idParam(c);
  const input = await readJson(
    c,
    z.object({
      rating: z.number().int().min(1, 'Choose 1 to 5 stars').max(5),
      riderRating: z.number().int().min(1).max(5).nullable().default(null),
      comment: zOptionalText('Review', 500),
    }),
  );
  await c.var.db.transaction(async (tx) => {
    const [order] = await tx.query<{ restaurant_id: number; rider_id: number | null; status: string }>(
      'SELECT restaurant_id, rider_id, status FROM orders WHERE id = $1 AND customer_id = $2',
      [orderId, user.id],
    );
    if (!order) throw notFound('Order');
    if (order.status !== 'delivered') throw conflict('You can rate an order after it is delivered.');
    const [review] = await tx.query(
      `INSERT INTO reviews (order_id, customer_id, restaurant_id, rider_id, rating, rider_rating, comment)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (order_id) DO NOTHING RETURNING id`,
      [orderId, user.id, order.restaurant_id, order.rider_id, input.rating, input.riderRating, input.comment],
    );
    if (!review) throw conflict('You have already rated this order.');
    await updateRestaurantRating(tx, order.restaurant_id);
  });
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewerFor(user.id)) }, 201);
});

// ---------- Refer a friend: points ----------

customerRoutes.get('/rewards', async (c) => c.json({ rewards: await rewardsOf(c.var.db, currentUser(c).id, await getSettings(c.var.db)) }));

customerRoutes.post('/rewards/code', async (c) => {
  const user = currentUser(c);
  const { code } = await readJson(c, z.object({ code: zText('Friend code', 20) }));
  await rateLimit(c.var.db, `friend-code:${user.id}`, 10, 3600);
  await useReferralCode(c.var.db, user.id, code);
  return c.json({ rewards: await rewardsOf(c.var.db, user.id, await getSettings(c.var.db)) });
});

// ---------- What the customer likes, and meal-time notifications ----------

const preferencesSchema = z.object({
  diet: zDiet,
  tastes: zTastes,
  mealAlerts: z
    .array(z.enum(ALERT_MEALS as [MealId, ...MealId[]]))
    .max(ALERT_MEALS.length)
    .default(['lunch', 'snacks', 'dinner']),
});

customerRoutes.get('/preferences', async (c) => c.json({ preferences: await getPreferences(c.var.db, currentUser(c).id) }));

customerRoutes.put('/preferences', async (c) => {
  const input: CustomerPreferences = await readJson(c, preferencesSchema);
  await c.var.db.query(
    `INSERT INTO customer_preferences (user_id, diet, tastes, meal_alerts) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE SET diet = EXCLUDED.diet, tastes = EXCLUDED.tastes, meal_alerts = EXCLUDED.meal_alerts, updated_at = now()`,
    [currentUser(c).id, [...new Set(input.diet)], [...new Set(input.tastes)], [...new Set(input.mealAlerts)]],
  );
  return c.json({
    preferences: await getPreferences(c.var.db, currentUser(c).id),
  });
});

/** Sends a meal-time suggestion now, so a customer can see what the notifications look like. */
customerRoutes.post('/push/test', async (c) => {
  const user = currentUser(c);
  await rateLimit(c.var.db, `push-test:${user.id}`, 10, 600);
  const settings = await getSettings(c.var.db);
  const suggestion = await mealSuggestion(c.var.db, {
    at: new Date(),
    timeZone: settings.timezone,
    prefs: await getPreferences(c.var.db, user.id),
    name: user.name,
    customerId: user.id,
    language: user.language,
  });
  const message = notificationFor(suggestion, user.name, 0, user.language) ?? {
    title: `${settings.appName} notifications are on`,
    body: 'We will suggest something tasty at meal times.',
    url: '/',
  };
  const sent = await sendPush(c.var.db, c.var.env, user.id, message);
  return c.json({ sent, message });
});

/**
 * Meal-time notifications for the next few days, for the Android and iPhone apps:
 * they schedule these on the phone, so no server needs to wake them.
 */
customerRoutes.get('/meal-alerts/plan', async (c) => {
  const user = currentUser(c);
  const settings = await getSettings(c.var.db);
  const prefs = await getPreferences(c.var.db, user.id);
  const meals = prefs?.mealAlerts ?? ['lunch', 'snacks', 'dinner'];
  const plan: { at: string; title: string; body: string; url: string }[] = [];
  const now = Date.now();
  for (const mealId of meals) {
    const meal = mealById(mealId);
    if (meal.alertHour === null) continue;
    const suggestion = await mealSuggestion(c.var.db, {
      at: new Date(),
      timeZone: settings.timezone,
      prefs,
      name: user.name,
      customerId: user.id,
      language: user.language,
      meal: mealId,
    });
    for (let day = 0; day < 7; day += 1) {
      const message = notificationFor(suggestion, user.name, day, user.language);
      if (!message) continue;
      const at = zonedTime(localDay(new Date(now + day * 86_400_000), settings.timezone), meal.alertHour, 30, settings.timezone);
      if (at.getTime() > now + 60_000)
        plan.push({
          at: at.toISOString(),
          title: message.title,
          body: message.body,
          url: message.url,
        });
    }
  }
  plan.sort((a, b) => a.at.localeCompare(b.at));
  return c.json({ plan });
});

/** The moment that is hour:minute on `day` (YYYY-MM-DD) in a time zone. */
function zonedTime(day: string, hour: number, minute: number, timeZone: string): Date {
  const guess = new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`);
  // How far the zone is from UTC at that moment (India: +5:30, no daylight saving).
  const zoned = new Date(guess.toLocaleString('en-US', { timeZone }));
  const utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess.getTime() - (zoned.getTime() - utc.getTime()));
}
