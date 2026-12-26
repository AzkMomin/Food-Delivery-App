// Delivery riders: going online, taking orders and completing deliveries.
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { LIMITS, RIDER_CLAIMABLE_STATUSES, RIDER_STATUSES, type VehicleType } from '../../shared/constants.ts';
import type { DeliveryAddress, RiderJob, RiderProfile } from '../../shared/types.ts';
import type { AppContext } from '../context.ts';
import { conflict, HttpError } from '../lib/errors.ts';
import { distanceBetween } from '../lib/geo.ts';
import { bearing, kmBetween } from '../../shared/geo.ts';
import { dayQuery, idParam, readJson, readQuery, zAmount, zOptionalText } from '../lib/validate.ts';
import { currentUser, requireRole, riderMayWorkHere } from '../middleware/auth.ts';
import {
  changeOrderStatus,
  claimOrder,
  getOrderDetail,
  listOrders,
  markReached,
  RIDER_ACTIVE_STATUSES,
  riderPings,
  trackRider,
  type Viewer,
} from '../services/orders.ts';
import { cancelHandover, requestHandover, riderHandovers } from '../services/handovers.ts';
import { notifyCustomer, ringStaff } from '../services/orderNotices.ts';
import { logRider, riderDay } from '../services/riderDay.ts';
import { riderEarnings } from '../services/reports.ts';
import { getSettings } from '../services/settings.ts';
import { iso } from '../services/util.ts';

export const riderRoutes = new Hono<AppContext>();
riderRoutes.use('*', requireRole('rider'));
// Riders work in the Rider app, which can share location in the background. iPhone
// riders use the website until there is an iPhone app. The owner can allow the
// website for everyone (Owner > Settings > Rider app).
riderRoutes.use('*', async (c, next) => {
  if (!(await riderMayWorkHere(c, (await getSettings(c.var.db)).riderWebAccess))) {
    throw new HttpError(403, 'use_rider_app', 'On Android, riders work in the Wahh! Zaika Rider app. Download it on your phone and log in there.');
  }
  await next();
});

async function profileOf(c: Context<AppContext>): Promise<RiderProfile> {
  const userId = currentUser(c).id;
  const [row] = await c.var.db.query<{
    is_online: boolean;
    break_started_at: Date | null;
    vehicle_type: VehicleType;
    vehicle_number: string;
    photo_url: string;
    lat: number | null;
    lng: number | null;
  }>(
    `INSERT INTO rider_profiles (user_id) VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING is_online, break_started_at, vehicle_type, vehicle_number, photo_url, lat, lng`,
    [userId],
  );
  return {
    status: !row!.is_online ? 'offline' : row!.break_started_at ? 'break' : 'online',
    breakStartedAt: iso(row!.break_started_at),
    isOnline: row!.is_online,
    vehicleType: row!.vehicle_type,
    vehicleNumber: row!.vehicle_number,
    photoUrl: row!.photo_url,
    lat: row!.lat,
    lng: row!.lng,
  };
}

/**
 * Riders work only with their location on: the app sends it every few seconds,
 * and going online, taking, picking up and delivering orders need a fresh one.
 */
async function requireFreshLocation(c: Context<AppContext>) {
  const [row] = await c.var.db.query<{ fresh: boolean }>(
    `SELECT location_updated_at > now() - make_interval(secs => $2) AS fresh FROM rider_profiles WHERE user_id = $1`,
    [currentUser(c).id, LIMITS.riderLocationMaxAgeSeconds],
  );
  if (!row?.fresh) throw new HttpError(409, 'location_required', 'Turn on your location to continue. Riders can only work with location on.');
}

async function activeDeliveries(c: Context<AppContext>): Promise<number> {
  const [busy] = await c.var.db.query<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM orders WHERE rider_id = $1 AND status = ANY($2::text[])',
    [currentUser(c).id, RIDER_ACTIVE_STATUSES],
  );
  return busy!.count;
}

const zLat = z.number().min(-90).max(90);
const zLng = z.number().min(-180).max(180);

const viewer = (c: Context<AppContext>): Viewer => ({ id: currentUser(c).id, role: 'rider', restaurantId: null });

riderRoutes.get('/me', async (c) => c.json({ profile: await profileOf(c) }));

riderRoutes.patch('/status', async (c) => {
  const input = await readJson(
    c,
    z.object({
      status: z.enum(RIDER_STATUSES).optional(),
      /** Older apps send only this. */
      isOnline: z.boolean().optional(),
      /** The rider's position right now, sent when going online. */
      lat: zLat.optional(),
      lng: zLng.optional(),
    }),
  );
  const status = input.status ?? (input.isOnline ? 'online' : input.isOnline === false ? 'offline' : null);
  if (!status) throw new HttpError(400, 'validation_failed', 'Choose online, break or offline.');
  const me = await profileOf(c);
  const userId = currentUser(c).id;

  if (status === 'online') {
    if (input.lat !== undefined && input.lng !== undefined) {
      await c.var.db.query('UPDATE rider_profiles SET lat = $2, lng = $3, location_updated_at = now() WHERE user_id = $1', [
        userId,
        input.lat,
        input.lng,
      ]);
    }
    await requireFreshLocation(c);
    await c.var.db.query('UPDATE rider_profiles SET is_online = true, break_started_at = NULL WHERE user_id = $1', [userId]);
    if (me.status !== 'online') await logRider(c.var.db, userId, 'online');
  } else if (status === 'break') {
    if (me.status === 'offline') throw conflict('Go online first. A break is a pause while you are online.');
    if (me.status !== 'break') {
      if ((await activeDeliveries(c)) > 0) throw conflict('Finish your current delivery before taking a break.', 'rider_busy');
      await c.var.db.query('UPDATE rider_profiles SET break_started_at = now() WHERE user_id = $1', [userId]);
      await logRider(c.var.db, userId, 'break');
    }
  } else {
    if ((await activeDeliveries(c)) > 0) throw conflict('Finish your current delivery before going offline.', 'rider_busy');
    await c.var.db.query('UPDATE rider_profiles SET is_online = false, break_started_at = NULL WHERE user_id = $1', [userId]);
    if (me.status !== 'offline') await logRider(c.var.db, userId, 'offline');
  }
  return c.json({ profile: await profileOf(c) });
});

riderRoutes.post('/location', async (c) => {
  const input = await readJson(
    c,
    z.object({
      lat: zLat,
      lng: zLng,
      /** Direction (degrees) and speed from the phone's GPS, when it knows them. */
      heading: z.number().min(0).max(360).nullish(),
      speedKmh: z.number().min(0).max(300).nullish(),
    }),
  );
  const { lat, lng } = input;
  const riderId = currentUser(c).id;
  const [last] = await c.var.db.query<{ lat: number | null; lng: number | null }>('SELECT lat, lng FROM rider_profiles WHERE user_id = $1', [
    riderId,
  ]);
  const from = last && last.lat !== null && last.lng !== null ? { lat: last.lat, lng: last.lng } : null;
  // A phone without a compass: work the direction out from the last place, once they really moved.
  const moved = from !== null && kmBetween(from, { lat, lng }) > 0.015;
  const heading = input.heading ?? (moved ? bearing(from, { lat, lng }) : null);
  await c.var.db.query(
    `UPDATE rider_profiles SET lat = $2, lng = $3, location_updated_at = now(), heading = COALESCE($4, heading), speed_kmh = $5 WHERE user_id = $1`,
    [riderId, lat, lng, heading, input.speedKmh ?? null],
  );
  // Keeps the path of the orders being carried, and notices arrivals.
  await trackRider(c.var.db, riderId, lat, lng);
  // The phone rings when a new order is here, even while the app is in the background.
  return c.json({ ok: true, orders: await riderPings(c.var.db, riderId) });
});

riderRoutes.get('/orders/available', async (c) => {
  const profile = await profileOf(c);
  const settings = await getSettings(c.var.db);
  // When admins assign every order (the default), riders do not pick from a list.
  if (profile.status !== 'online' || !settings.riderSelfAssign) return c.json({ jobs: [] });
  const rows = await c.var.db.query<{
    id: number;
    status: RiderJob['status'];
    total: number;
    payment_method: string;
    placed_at: Date;
    address: DeliveryAddress;
    name: string;
    r_address: string;
    r_city: string;
    lat: number | null;
    lng: number | null;
    item_count: number;
  }>(
    `SELECT o.id, o.status, o.total, o.payment_method, o.placed_at, o.address, r.name, r.address AS r_address, r.city AS r_city,
       r.lat, r.lng, (SELECT COALESCE(SUM(quantity), 0)::int FROM order_items WHERE order_id = o.id) AS item_count
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.rider_id IS NULL AND o.status = ANY($1::text[])
     ORDER BY o.placed_at LIMIT 50`,
    [RIDER_CLAIMABLE_STATUSES],
  );

  // Hide restaurants far away from the rider, when both locations are known.
  const farLimit = Math.max(settings.maxDeliveryKm * 2, 15);
  const jobs: RiderJob[] = rows
    .map((row) => ({
      id: row.id,
      status: row.status,
      restaurantName: row.name,
      restaurantAddress: `${row.r_address}, ${row.r_city}`,
      // The full address is shown only after the rider takes the order.
      dropArea: [row.address.line2 || row.address.landmark, row.address.city, row.address.pincode].filter(Boolean).join(', '),
      distanceKm: distanceBetween(profile, row),
      itemCount: row.item_count,
      total: row.total,
      paymentMethod: row.payment_method,
      payout: settings.riderPayoutPerDelivery,
      placedAt: iso(row.placed_at)!,
    }))
    .filter((job) => job.distanceKm === null || job.distanceKm <= farLimit)
    .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  return c.json({ jobs });
});

riderRoutes.get('/orders/active', async (c) => {
  const me = viewer(c);
  const rows = await c.var.db.query<{ id: number }>('SELECT id FROM orders WHERE rider_id = $1 AND status = ANY($2::text[]) ORDER BY placed_at', [
    me.id,
    RIDER_ACTIVE_STATUSES,
  ]);
  const orders = await Promise.all(rows.map((row) => getOrderDetail(c.var.db, row.id, me)));
  return c.json({ orders });
});

riderRoutes.get('/orders/history', async (c) => {
  const result = await listOrders(c.var.db, {
    where: "o.rider_id = $1 AND o.status IN ('delivered', 'cancelled', 'rejected')",
    params: [currentUser(c).id],
    limit: 50,
    offset: 0,
    amount: 'total',
  });
  return c.json(result);
});

riderRoutes.post('/orders/:id/claim', async (c) => {
  const orderId = idParam(c);
  await profileOf(c);
  await requireFreshLocation(c);
  await claimOrder(c.var.db, currentUser(c).id, orderId);
  await notifyCustomer(c.var.db, c.var.env, orderId, 'rider_assigned');
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewer(c)) });
});

// Riders cannot give back or cancel an order they took. An admin can change the rider.

const zCode = (what: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{4}$/, `Enter the 4-digit ${what}`);

/** "I have reached the restaurant / the customer", when GPS has not noticed it yet. */
riderRoutes.post('/orders/:id/reached', async (c) => {
  const orderId = idParam(c);
  const { where } = await readJson(c, z.object({ where: z.enum(['restaurant', 'customer']) }));
  await requireFreshLocation(c);
  const me = currentUser(c).id;
  const position = await c.var.db.query<{
    lat: number | null;
    lng: number | null;
  }>('SELECT lat, lng FROM rider_profiles WHERE user_id = $1', [me]);
  await markReached(c.var.db, {
    orderId,
    riderId: me,
    where,
    how: 'button',
    lat: position[0]?.lat ?? null,
    lng: position[0]?.lng ?? null,
  });
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewer(c)) });
});

/** The rider has the food: with the restaurant's pickup code, or just a tap for cash orders. */
riderRoutes.post('/orders/:id/pickup', async (c) => {
  const orderId = idParam(c);
  // Cash orders have no code.
  const { code } = await readJson(c, z.object({ code: zCode('pickup code').optional() }));
  await requireFreshLocation(c);
  await changeOrderStatus(c.var.db, {
    orderId,
    to: 'picked_up',
    viewer: viewer(c),
    code,
  });
  await notifyCustomer(c.var.db, c.var.env, orderId, 'picked_up');
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewer(c)) });
});

/** Delivered: with the customer's delivery code, or just a tap for cash orders. */
riderRoutes.post('/orders/:id/deliver', async (c) => {
  const orderId = idParam(c);
  const input = await readJson(
    c,
    z.object({
      code: zCode('delivery code').optional(),
      otp: zCode('delivery code').optional(),
    }),
  );
  const code = input.code ?? input.otp;
  await requireFreshLocation(c);
  await changeOrderStatus(c.var.db, {
    orderId,
    to: 'delivered',
    viewer: viewer(c),
    code,
  });
  await notifyCustomer(c.var.db, c.var.env, orderId, 'delivered');
  return c.json({ order: await getOrderDetail(c.var.db, orderId, viewer(c)) });
});

riderRoutes.get('/earnings', async (c) => {
  const settings = await getSettings(c.var.db);
  return c.json({ earnings: await riderEarnings(c.var.db, currentUser(c).id, settings) });
});

// ---------- The rider's own record: photo, day and cash ----------

/** The picture customers see. It must be one this rider uploaded; '' removes it. */
riderRoutes.put('/photo', async (c) => {
  const riderId = currentUser(c).id;
  const { photoUrl } = await readJson(c, z.object({ photoUrl: z.string().regex(/^(\/api\/images\/\d{1,9})?$/, 'Please upload a photo.') }));
  await profileOf(c);
  await c.var.db.transaction(async (tx) => {
    const id = photoUrl ? Number(photoUrl.split('/').pop()) : null;
    if (id !== null) {
      const [image] = await tx.query('SELECT id FROM images WHERE id = $1 AND uploaded_by = $2', [id, riderId]);
      if (!image) throw new HttpError(400, 'validation_failed', 'Please upload a photo.');
    }
    await tx.query('UPDATE rider_profiles SET photo_url = $2 WHERE user_id = $1', [riderId, photoUrl]);
    // The rider's older pictures are not needed any more.
    await tx.query('DELETE FROM images WHERE uploaded_by = $1 AND id IS DISTINCT FROM $2', [riderId, id]);
  });
  return c.json({ profile: await profileOf(c) });
});

/** Logins, time online and every order step of one day. */
riderRoutes.get('/day', async (c) => c.json({ day: await riderDay(c.var.db, currentUser(c).id, readQuery(c, dayQuery).day) }));

riderRoutes.get('/handovers', async (c) => c.json({ handovers: await riderHandovers(c.var.db, currentUser(c).id) }));

/** "I am handing over this much cash": staff are told, and one of them approves it. */
riderRoutes.post('/handovers', async (c) => {
  const user = currentUser(c);
  const { amount, note } = await readJson(c, z.object({ amount: zAmount.min(1, 'Enter an amount'), note: zOptionalText('Note', 200) }));
  const handover = await requestHandover(c.var.db, user.id, amount, note);
  await ringStaff(c.var.db, c.var.env, {
    title: `${user.name} is handing over cash`,
    body: `₹${amount / 100}. Count it, then approve the request.`,
    url: '/admin/handovers',
    tag: `handover-${handover.id}`,
  });
  return c.json({ handover }, 201);
});

riderRoutes.post('/handovers/:id/cancel', async (c) => {
  await cancelHandover(c.var.db, currentUser(c).id, idParam(c));
  return c.json({ ok: true });
});
