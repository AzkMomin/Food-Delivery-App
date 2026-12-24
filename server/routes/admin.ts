// Operations team (admins and owners): orders, restaurants, people, coupons
// and reviews. Nothing here reports sales totals; those live in owner.ts.
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  ACTIVE_ORDER_STATUSES,
  ORDER_STATUSES,
  RESTAURANT_STATUSES,
  VEHICLE_TYPES,
} from '../../shared/constants.ts';
import type { Address, AdminOverview, AdminUser, CustomerDetail, Review } from '../../shared/types.ts';
import type { AppContext } from '../context.ts';
import { conflict, forbidden, notFound } from '../lib/errors.ts';
import { idParam, readJson, readQuery, zEmail, zId, zMobile, zName, zOptionalText, zPassword, zPhone } from '../lib/validate.ts';
import { assertMayChangeAccount, assertMayCreateAccounts, currentUser, requireRole } from '../middleware/auth.ts';
import { couponSchema, saveCoupon, toCoupon, type CouponRow } from '../services/coupons.ts';
import {
  assignRider,
  changeOrderStatus,
  getOrderDetail,
  listOrders,
  liveBoard,
  RIDER_ACTIVE_STATUSES,
  riderChoices,
  type Viewer,
} from '../services/orders.ts';
import { hiddenRestaurantIds, setHiddenRestaurants } from '../services/hiddenRestaurants.ts';
import { notifyCustomer, ringRider } from '../services/orderNotices.ts';
import { findUserByPhone } from '../services/otp.ts';
import { today } from '../services/reports.ts';
import {
  createRestaurant,
  findRestaurant,
  MANAGED_SELECT,
  restaurantSchema,
  toManaged,
  updateRestaurant,
  type ManagedRow,
} from '../services/restaurants.ts';
import { rewardsOf } from '../services/rewards.ts';
import { updateRestaurantRating } from '../services/reviews.ts';
import { getSettings } from '../services/settings.ts';
import { getPreferences } from '../services/suggestions.ts';
import { iso, likePattern } from '../services/util.ts';
import { createUser, findUserById, setPassword, toUser, type UserRow } from '../services/users.ts';
import { addMenuRoutes } from './menuRoutes.ts';

export const adminRoutes = new Hono<AppContext>();
adminRoutes.use('*', requireRole(['admin', 'owner']));

const viewer = (c: Context<AppContext>): Viewer => {
  const user = currentUser(c);
  return { id: user.id, role: user.role, restaurantId: null };
};
const isOwner = (c: Context<AppContext>) => currentUser(c).role === 'owner';

// ---------- Dashboard ----------

adminRoutes.get('/overview', async (c) => {
  const settings = await getSettings(c.var.db);
  const day = await today(c.var.db, settings.timezone);
  const [row] = await c.var.db.query<AdminOverview>(
    `SELECT
       (SELECT COUNT(*) FROM orders WHERE placed_at >= ($2::date::timestamp AT TIME ZONE $1))::int AS "ordersToday",
       (SELECT COUNT(*) FROM orders WHERE delivered_at >= ($2::date::timestamp AT TIME ZONE $1))::int AS "deliveredToday",
       (SELECT COUNT(*) FROM orders WHERE cancelled_at >= ($2::date::timestamp AT TIME ZONE $1))::int AS "cancelledToday",
       (SELECT COUNT(*) FROM orders WHERE status = ANY($3::text[]))::int AS "activeOrders",
       (SELECT COUNT(*) FROM orders WHERE status = 'placed')::int AS "awaitingAcceptance",
       (SELECT COUNT(*) FROM orders WHERE status = ANY($3::text[]) AND rider_id IS NULL AND status <> 'placed')::int AS "unassignedOrders",
       (SELECT COUNT(*) FROM rider_profiles p JOIN users u ON u.id = p.user_id WHERE p.is_online AND p.break_started_at IS NULL AND u.status = 'active')::int AS "ridersOnline",
       (SELECT COUNT(*) FROM restaurants WHERE status = 'active')::int AS "activeRestaurants",
       (SELECT COUNT(*) FROM users WHERE role = 'customer')::int AS "customers",
       (SELECT COUNT(*) FROM restaurants WHERE status = 'pending')::int AS "pendingRestaurants",
       (SELECT COUNT(*) FROM users WHERE role = 'rider' AND status = 'pending')::int AS "pendingRiders"`,
    [settings.timezone, day, ACTIVE_ORDER_STATUSES],
  );
  return c.json({ overview: row });
});

/** Every order in progress with its rider and their location, and every rider who is online. */
adminRoutes.get('/live', async (c) => c.json({ board: await liveBoard(c.var.db) }));

// ---------- Orders ----------

const orderQuery = z.object({
  status: z.enum(['active', 'all', ...ORDER_STATUSES]).default('active'),
  q: z.string().trim().max(60).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

adminRoutes.get('/orders', async (c) => {
  const { status, q, page } = readQuery(c, orderQuery);
  const conditions = ['TRUE'];
  const params: unknown[] = [];
  const add = (value: unknown) => `$${params.push(value)}`;
  if (status === 'active') conditions.push(`o.status = ANY(${add(ACTIVE_ORDER_STATUSES)}::text[])`);
  else if (status !== 'all') conditions.push(`o.status = ${add(status)}`);
  if (q) {
    const number = q.replace(/^#/, '');
    if (/^[\d-]+$/.test(number)) {
      // The whole order number, or any part of it such as today's date.
      const like = add(likePattern(number));
      conditions.push(`(o.order_no LIKE ${like} OR c.phone LIKE ${like})`);
    } else {
      const like = add(likePattern(q));
      conditions.push(`(c.name ILIKE ${like} OR r.name ILIKE ${like} OR rd.name ILIKE ${like})`);
    }
  }
  const result = await listOrders(c.var.db, {
    where: conditions.join(' AND '),
    params,
    limit: 25,
    offset: (page - 1) * 25,
    amount: isOwner(c) ? 'total' : 'hidden',
  });
  return c.json(result);
});

adminRoutes.get('/orders/:id', async (c) => c.json({ order: await getOrderDetail(c.var.db, idParam(c), viewer(c)) }));

adminRoutes.post('/orders/:id/status', async (c) => {
  const orderId = idParam(c);
  const { status, reason } = await readJson(
    c,
    z.object({
      status: z.enum(ORDER_STATUSES),
      reason: zOptionalText('Reason', 200),
    }),
  );
  await changeOrderStatus(c.var.db, {
    orderId,
    to: status,
    viewer: viewer(c),
    reason,
  });
  if (status === 'accepted' || status === 'picked_up' || status === 'delivered') await notifyCustomer(c.var.db, c.var.env, orderId, status);
  if (status === 'ready') await ringRider(c.var.db, c.var.env, orderId, 'ready');
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewer(c)) });
});

/** Riders to choose from when assigning this order, nearest to the restaurant first. */
adminRoutes.get('/orders/:id/riders', async (c) => c.json({ riders: await riderChoices(c.var.db, idParam(c)) }));

adminRoutes.post('/orders/:id/assign', async (c) => {
  const orderId = idParam(c);
  const { riderId, reason } = await readJson(c, z.object({ riderId: zId.nullable(), reason: zOptionalText('Reason', 200) }));
  await assignRider(c.var.db, orderId, riderId, viewer(c), reason);
  if (riderId) {
    await ringRider(c.var.db, c.var.env, orderId, 'new');
    await notifyCustomer(c.var.db, c.var.env, orderId, 'rider_assigned');
  }
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewer(c)) });
});

// ---------- People ----------

const USER_SELECT = `
  SELECT u.*, r.name AS restaurant_name, p.is_online, p.break_started_at, p.vehicle_type, p.vehicle_number, p.lat, p.lng,
    (SELECT COUNT(*) FROM orders o WHERE o.rider_id = u.id AND o.status = ANY($1::text[]))::int AS active_deliveries,
    (SELECT COUNT(*) FROM hidden_restaurants h WHERE h.customer_id = u.id)::int AS hidden_restaurants
  FROM users u
  LEFT JOIN restaurants r ON r.owner_user_id = u.id
  LEFT JOIN rider_profiles p ON p.user_id = u.id`;

type AdminUserRow = UserRow & {
  restaurant_name: string | null;
  is_online: boolean | null;
  break_started_at: Date | null;
  vehicle_type: (typeof VEHICLE_TYPES)[number] | null;
  vehicle_number: string | null;
  lat: number | null;
  lng: number | null;
  active_deliveries: number;
  hidden_restaurants: number;
};

function toAdminUser(row: AdminUserRow): AdminUser {
  return {
    ...toUser(row),
    restaurantName: row.restaurant_name,
    hiddenRestaurants: row.hidden_restaurants,
    rider:
      row.role === 'rider'
        ? {
            status: !row.is_online ? 'offline' : row.break_started_at ? 'break' : 'online',
            isOnline: row.is_online ?? false,
            breakStartedAt: iso(row.break_started_at),
            vehicleType: row.vehicle_type ?? 'motorbike',
            vehicleNumber: row.vehicle_number ?? '',
            lat: row.lat,
            lng: row.lng,
            activeDeliveries: row.active_deliveries,
          }
        : null,
  };
}

const managedRoles = z.enum(['customer', 'restaurant', 'rider']);

adminRoutes.get('/users', async (c) => {
  const { role, q } = readQuery(c, z.object({ role: managedRoles, q: z.string().trim().max(60).default('') }));
  const rows = await c.var.db.query<AdminUserRow>(
    `${USER_SELECT}
     WHERE u.role = $2 AND ($3 = '' OR u.name ILIKE $4 OR u.email ILIKE $4 OR u.phone LIKE $4)
     ORDER BY (u.status = 'pending') DESC, (p.is_online AND p.break_started_at IS NULL) DESC NULLS LAST, p.is_online DESC NULLS LAST, u.id DESC
     LIMIT 200`,
    [RIDER_ACTIVE_STATUSES, role, q, likePattern(q)],
  );
  return c.json({ users: rows.map(toAdminUser) });
});

adminRoutes.post('/users', async (c) => {
  assertMayCreateAccounts(c);
  const input = await readJson(
    c,
    z
      .object({
        role: z.enum(['customer', 'rider']),
        name: zName,
        phone: zMobile,
        // People log in with their phone number and an OTP, so these are not needed.
        email: zEmail.optional(),
        password: zPassword.optional(),
        vehicleType: z.enum(VEHICLE_TYPES).default('motorbike'),
        vehicleNumber: zOptionalText('Vehicle number', 20),
      })
      .refine((v) => v.role !== 'rider' || v.vehicleType === 'bicycle' || v.vehicleNumber.length >= 4, {
        message: 'Enter the vehicle number',
        path: ['vehicleNumber'],
      }),
  );
  const user = await c.var.db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`signup:${input.role}:${input.phone}`]);
    if (await findUserByPhone(tx, input.role, input.phone)) throw conflict(`This phone number already has a ${input.role} account.`, 'phone_taken');
    const created = await createUser(tx, input);
    if (input.role === 'rider') {
      await tx.query('INSERT INTO rider_profiles (user_id, vehicle_type, vehicle_number) VALUES ($1, $2, $3)', [
        created.id,
        input.vehicleType,
        input.vehicleNumber,
      ]);
    }
    return created;
  });
  return c.json({ id: user.id }, 201);
});

/** Admins may not touch admin or owner accounts (owners manage those under Staff). */
async function managedUser(c: Context<AppContext>) {
  const user = await findUserById(c.var.db, idParam(c));
  if (!user) throw notFound('User');
  if (user.role === 'admin' || user.role === 'owner') throw forbidden('Only an owner can change staff accounts.');
  assertMayChangeAccount(c, user);
  return user;
}

adminRoutes.patch('/users/:id/status', async (c) => {
  const user = await managedUser(c);
  const { status } = await readJson(c, z.object({ status: z.enum(['active', 'disabled']) }));
  await c.var.db.transaction(async (tx) => {
    await tx.query('UPDATE users SET status = $2 WHERE id = $1', [user.id, status]);
    if (status === 'disabled' && user.role === 'rider') {
      // Free their waiting orders so another rider can take them.
      await tx.query('UPDATE orders SET rider_id = NULL, updated_at = now() WHERE rider_id = $1 AND status = ANY($2::text[])', [
        user.id,
        ['accepted', 'preparing', 'ready'],
      ]);
      await tx.query('UPDATE rider_profiles SET is_online = false, break_started_at = NULL WHERE user_id = $1', [user.id]);
    }
  });
  return c.json({ ok: true });
});

adminRoutes.post('/users/:id/password', async (c) => {
  const user = await managedUser(c);
  const { password } = await readJson(c, z.object({ password: zPassword }));
  await setPassword(c.var.db, user.id, password);
  return c.json({ ok: true });
});

/** Restaurants this customer does not see and cannot order from. */
async function managedCustomer(c: Context<AppContext>) {
  const user = await managedUser(c);
  if (user.role !== 'customer') throw notFound('Customer');
  return user;
}

/** One customer: what they told us at sign-up, their addresses and order counts. */
adminRoutes.get('/customers/:id', async (c) => {
  const { tokenVersion: _, ...user } = await managedCustomer(c);
  const db = c.var.db;
  const [orders] = await db.query<{ total: number; delivered: number; cancelled: number; last_at: Date | null }>(
    `SELECT COUNT(*)::int AS total, (COUNT(*) FILTER (WHERE status = 'delivered'))::int AS delivered,
       (COUNT(*) FILTER (WHERE status IN ('cancelled', 'rejected')))::int AS cancelled, MAX(placed_at) AS last_at
     FROM orders WHERE customer_id = $1`,
    [user.id],
  );
  const favourites = await db.query<{ name: string }>(
    `SELECT r.name FROM orders o JOIN restaurants r ON r.id = o.restaurant_id WHERE o.customer_id = $1 AND o.status = 'delivered'
     GROUP BY r.id, r.name ORDER BY COUNT(*) DESC, r.name LIMIT 3`,
    [user.id],
  );
  const [friend] = await db.query<{ name: string }>('SELECT f.name FROM users u JOIN users f ON f.id = u.referred_by WHERE u.id = $1', [user.id]);
  const customer: CustomerDetail = {
    user,
    preferences: await getPreferences(db, user.id),
    addresses: await db.query<Address>(
      'SELECT id, label, recipient_name AS "recipientName", phone, line1, line2, landmark, city, pincode, lat, lng FROM addresses WHERE user_id = $1 ORDER BY id DESC',
      [user.id],
    ),
    orders: { total: orders!.total, delivered: orders!.delivered, cancelled: orders!.cancelled, lastAt: iso(orders!.last_at) },
    favouriteRestaurants: favourites.map((r) => r.name),
    rewards: await rewardsOf(db, user.id, await getSettings(db)),
    referredBy: friend?.name ?? null,
  };
  return c.json({ customer });
});

adminRoutes.get('/users/:id/hidden-restaurants', async (c) => {
  const customer = await managedCustomer(c);
  return c.json({ restaurantIds: await hiddenRestaurantIds(c.var.db, customer.id) });
});

adminRoutes.put('/users/:id/hidden-restaurants', async (c) => {
  const customer = await managedCustomer(c);
  const { restaurantIds } = await readJson(c, z.object({ restaurantIds: z.array(zId).max(2000) }));
  return c.json({ restaurantIds: await setHiddenRestaurants(c.var.db, customer.id, restaurantIds, currentUser(c).id) });
});

// ---------- Restaurants ----------

const partnerAccount = z.object({ name: zName, email: zEmail, phone: zPhone, password: zPassword });
const commission = z.number().min(0).max(90).nullable().optional();

async function managedRestaurant(c: Context<AppContext>, id: number) {
  const [row] = await c.var.db.query<ManagedRow>(`${MANAGED_SELECT} WHERE r.id = $1`, [id]);
  if (!row) throw notFound('Restaurant');
  return toManaged(row, isOwner(c));
}

adminRoutes.get('/restaurants', async (c) => {
  const rows = await c.var.db.query<ManagedRow>(`${MANAGED_SELECT} ORDER BY (r.status = 'pending') DESC, r.name`);
  return c.json({ restaurants: rows.map((row) => toManaged(row, isOwner(c))) });
});

adminRoutes.post('/restaurants', async (c) => {
  const input = await readJson(c, z.object({ restaurant: restaurantSchema, partner: partnerAccount.nullable().default(null), commissionPercent: commission }));
  if (input.partner) assertMayCreateAccounts(c);
  const id = await c.var.db.transaction(async (tx) => {
    const partner = input.partner ? await createUser(tx, { ...input.partner, role: 'restaurant' }) : null;
    const restaurant = await createRestaurant(tx, input.restaurant, { ownerUserId: partner?.id ?? null, status: 'active' });
    if (isOwner(c) && input.commissionPercent !== undefined) {
      await tx.query('UPDATE restaurants SET commission_percent = $2 WHERE id = $1', [restaurant.id, input.commissionPercent]);
    }
    return restaurant.id;
  });
  return c.json({ restaurant: await managedRestaurant(c, id) }, 201);
});

adminRoutes.get('/restaurants/:id', async (c) => c.json({ restaurant: await managedRestaurant(c, idParam(c)) }));

adminRoutes.put('/restaurants/:id', async (c) => {
  const id = idParam(c);
  const input = await readJson(c, z.object({ restaurant: restaurantSchema, commissionPercent: commission }));
  await updateRestaurant(c.var.db, id, input.restaurant);
  // Commission is a money decision: ignored unless an owner sends it.
  if (isOwner(c) && input.commissionPercent !== undefined) {
    await c.var.db.query('UPDATE restaurants SET commission_percent = $2 WHERE id = $1', [id, input.commissionPercent]);
  }
  return c.json({ restaurant: await managedRestaurant(c, id) });
});

adminRoutes.patch('/restaurants/:id/status', async (c) => {
  const id = idParam(c);
  const { status } = await readJson(c, z.object({ status: z.enum(RESTAURANT_STATUSES) }));
  const restaurant = await findRestaurant(c.var.db, id);
  await c.var.db.transaction(async (tx) => {
    await tx.query('UPDATE restaurants SET status = $2 WHERE id = $1', [id, status]);
    // Approving a restaurant also approves the partner's account.
    if (status === 'active' && restaurant.owner_user_id) {
      await tx.query("UPDATE users SET status = 'active' WHERE id = $1 AND status = 'pending'", [restaurant.owner_user_id]);
    }
  });
  return c.json({ restaurant: await managedRestaurant(c, id) });
});

/** Gives a restaurant without a login its own partner account. */
adminRoutes.post('/restaurants/:id/partner', async (c) => {
  assertMayCreateAccounts(c);
  const id = idParam(c);
  const input = await readJson(c, partnerAccount);
  await c.var.db.transaction(async (tx) => {
    const restaurant = await findRestaurant(tx, id);
    if (restaurant.owner_user_id) throw conflict('This restaurant already has a partner account.');
    const partner = await createUser(tx, { ...input, role: 'restaurant' });
    await tx.query('UPDATE restaurants SET owner_user_id = $2 WHERE id = $1', [id, partner.id]);
  });
  return c.json({ restaurant: await managedRestaurant(c, id) }, 201);
});

addMenuRoutes(adminRoutes, '/restaurants/:id', async (c) => (await findRestaurant(c.var.db, idParam(c))).id);

// ---------- Coupons ----------

adminRoutes.get('/coupons', async (c) => {
  const rows = await c.var.db.query<CouponRow>(
    `SELECT c.*, (SELECT COUNT(*) FROM orders o WHERE o.coupon_code = c.code AND o.status NOT IN ('cancelled', 'rejected'))::int AS times_used
     FROM coupons c ORDER BY c.is_active DESC, c.id DESC`,
  );
  return c.json({ coupons: rows.map(toCoupon) });
});

adminRoutes.post('/coupons', async (c) => {
  const coupon = await saveCoupon(c.var.db, await readJson(c, couponSchema));
  if (!coupon) throw conflict('A coupon with this code already exists.');
  return c.json({ coupon }, 201);
});

adminRoutes.put('/coupons/:id', async (c) => {
  const id = idParam(c);
  const input = await readJson(c, couponSchema);
  const [clash] = await c.var.db.query('SELECT id FROM coupons WHERE code = $1 AND id <> $2', [input.code, id]);
  if (clash) throw conflict('A coupon with this code already exists.');
  const coupon = await saveCoupon(c.var.db, input, id);
  if (!coupon) throw notFound('Coupon');
  return c.json({ coupon });
});

adminRoutes.delete('/coupons/:id', async (c) => {
  const [row] = await c.var.db.query('DELETE FROM coupons WHERE id = $1 RETURNING id', [idParam(c)]);
  if (!row) throw notFound('Coupon');
  return c.json({ ok: true });
});

// ---------- Reviews ----------

adminRoutes.get('/reviews', async (c) => {
  const rows = await c.var.db.query<{
    id: number;
    order_id: number;
    order_no: string;
    rating: number;
    rider_rating: number | null;
    comment: string;
    name: string;
    restaurant: string;
    is_hidden: boolean;
    created_at: Date;
  }>(
    `SELECT v.id, v.order_id, o.order_no, v.rating, v.rider_rating, v.comment, u.name, r.name AS restaurant, v.is_hidden, v.created_at
     FROM reviews v JOIN users u ON u.id = v.customer_id JOIN restaurants r ON r.id = v.restaurant_id JOIN orders o ON o.id = v.order_id
     ORDER BY v.id DESC LIMIT 100`,
  );
  const reviews: Review[] = rows.map((row) => ({
    id: row.id,
    orderId: row.order_id,
    orderNo: row.order_no,
    rating: row.rating,
    riderRating: row.rider_rating,
    comment: row.comment,
    customerName: row.name,
    restaurantName: row.restaurant,
    isHidden: row.is_hidden,
    createdAt: iso(row.created_at)!,
  }));
  return c.json({ reviews });
});

adminRoutes.patch('/reviews/:id', async (c) => {
  const id = idParam(c);
  const { isHidden } = await readJson(c, z.object({ isHidden: z.boolean() }));
  await c.var.db.transaction(async (tx) => {
    const [review] = await tx.query<{ restaurant_id: number }>('UPDATE reviews SET is_hidden = $2 WHERE id = $1 RETURNING restaurant_id', [id, isHidden]);
    if (!review) throw notFound('Review');
    await updateRestaurantRating(tx, review.restaurant_id);
  });
  return c.json({ ok: true });
});
