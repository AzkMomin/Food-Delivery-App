// Everything that happens to an order: placing it, moving it through the
// kitchen and delivery, and showing it to each role with only what they need.
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  ACTIVE_ORDER_STATUSES,
  canTransition,
  CODE_ATTEMPTS,
  DELIVERY_METHOD_LABELS,
  canAssignRider,
  isActiveStatus,
  needsCodes,
  LIMITS,
  PICKUP_METHOD_LABELS,
  REACHED_RADIUS_KM,
  RIDER_CLAIMABLE_STATUSES,
  ROLE_LABELS,
  STATUS_LABELS,
  type EventKind,
  type HandoverMethod,
  type OrderStatus,
  type RiderStatus,
  type Role,
} from '../../shared/constants.ts';
import { percentOf } from '../../shared/money.ts';
import type {
  Bill,
  DeliveryAddress,
  LiveBoard,
  LiveOrder,
  LiveRider,
  OrderDetail,
  OrderLine,
  OrderListItem,
  OrderMilestones,
  Page,
  RiderChoice,
  RiderPing,
  RiderTask,
} from '../../shared/types.ts';
import type { Db, Queryable } from '../db/types.ts';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { distanceBetween } from '../lib/geo.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { zAmount, zId, zOptionalText } from '../lib/validate.ts';
import { cartLinesSchema, deliveryProblem, priceCart } from './pricing.ts';
import { returnPoints, rewardFirstDelivery, spendPoints } from './rewards.ts';
import { getSettings } from './settings.ts';
import { iso } from './util.ts';

export interface OrderRow {
  id: number;
  order_no: string;
  points_used: number;
  customer_id: number;
  restaurant_id: number;
  rider_id: number | null;
  status: OrderStatus;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  platform_fee: number;
  tax: number;
  total: number;
  coupon_code: string | null;
  payment_method: string;
  payment_status: string;
  address: DeliveryAddress;
  instructions: string;
  delivery_otp: string;
  eta_minutes: number;
  cancel_reason: string;
  cancelled_by_role: Role | null;
  placed_at: Date;
  approved_at: Date | null;
  accepted_at: Date | null;
  ready_at: Date | null;
  picked_up_at: Date | null;
  delivered_at: Date | null;
  cancelled_at: Date | null;
  pickup_otp: string;
  rider_code: string;
  rider_assigned_at: Date | null;
  reached_restaurant_at: Date | null;
  reached_customer_at: Date | null;
  assigned_from_lat: number | null;
  assigned_from_lng: number | null;
  pickup_method: HandoverMethod | null;
  delivery_method: HandoverMethod | null;
}

/** Who is looking at (or changing) an order. */
export interface Viewer {
  id: number;
  role: Role;
  restaurantId: number | null;
}

/** Statuses in which a rider is busy with an order. */
export const RIDER_ACTIVE_STATUSES: readonly OrderStatus[] = [...RIDER_CLAIMABLE_STATUSES, 'picked_up'];

export function canSee(order: Pick<OrderRow, 'customer_id' | 'restaurant_id' | 'rider_id' | 'approved_at'>, viewer: Viewer): boolean {
  switch (viewer.role) {
    case 'customer':
      return order.customer_id === viewer.id;
    case 'restaurant':
      // The restaurant gets an order only once an admin has approved it.
      return order.restaurant_id === viewer.restaurantId && order.approved_at !== null;
    case 'rider':
      return order.rider_id === viewer.id;
    case 'admin':
    case 'owner':
      return true;
  }
}

const code4 = () => String(randomInt(1000, 10000));

async function addEvent(
  db: Queryable,
  orderId: number,
  status: OrderStatus,
  actor: { id: number | null; role: Role },
  note = '',
  extra: { kind?: EventKind; lat?: number | null; lng?: number | null; previousRiderId?: number | null } = {},
) {
  // rider_id: who has the order at this moment, for the rider's own day.
  const sql = `INSERT INTO order_events (order_id, status, actor_id, actor_role, note, kind, lat, lng, previous_rider_id, rider_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, (SELECT rider_id FROM orders WHERE id = $1))`;
  await db.query(sql, [
    orderId,
    status,
    actor.id,
    actor.role,
    note,
    extra.kind ?? 'status',
    extra.lat ?? null,
    extra.lng ?? null,
    extra.previousRiderId ?? null,
  ]);
}

/** Where a rider is now, if their phone has sent a location. */
async function riderPosition(db: Queryable, riderId: number): Promise<{ lat: number | null; lng: number | null }> {
  const [row] = await db.query<{ lat: number | null; lng: number | null }>('SELECT lat, lng FROM rider_profiles WHERE user_id = $1', [riderId]);
  return { lat: row?.lat ?? null, lng: row?.lng ?? null };
}

// ---------- Placing an order ----------

export const createOrderSchema = z.object({
  restaurantId: zId,
  lines: cartLinesSchema,
  addressId: zId,
  couponCode: z.string().trim().max(20).nullable().default(null),
  usePoints: z.boolean().default(false),
  instructions: zOptionalText('Cooking instructions', 300),
  paymentMethod: z.literal('cod', { error: 'Only cash on delivery is available right now.' }),
  clientRequestId: z.string().min(8).max(64),
  expectedTotal: zAmount,
});
export type CreateOrderInput = z.output<typeof createOrderSchema>;

async function findByRequestId(db: Queryable, customerId: number, requestId: string): Promise<number | null> {
  const [row] = await db.query<{ id: number }>('SELECT id FROM orders WHERE customer_id = $1 AND client_request_id = $2', [customerId, requestId]);
  return row?.id ?? null;
}

interface AddressRow {
  label: string;
  recipient_name: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
}

/** Returns the order id. Sending the same request twice creates only one order. */
export async function createOrder(db: Db, customer: { id: number }, input: CreateOrderInput): Promise<{ orderId: number; created: boolean }> {
  const existing = await findByRequestId(db, customer.id, input.clientRequestId);
  if (existing) return { orderId: existing, created: false };

  await rateLimit(db, `order:${customer.id}`, 20, 600);
  const settings = await getSettings(db);
  if (!settings.acceptingOrders) throw conflict('We are not taking orders right now. Please try again later.', 'not_accepting');

  const [row] = await db.query<AddressRow>('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [input.addressId, customer.id]);
  if (!row) throw notFound('Delivery address');
  const address: DeliveryAddress = {
    label: row.label,
    recipientName: row.recipient_name,
    phone: row.phone,
    line1: row.line1,
    line2: row.line2,
    landmark: row.landmark,
    city: row.city,
    pincode: row.pincode,
    lat: row.lat,
    lng: row.lng,
  };

  const [active] = await db.query<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM orders WHERE customer_id = $1 AND status = ANY($2::text[])',
    [customer.id, ACTIVE_ORDER_STATUSES],
  );
  if (active!.count >= 5) throw conflict('You already have 5 orders in progress. Please wait for one to arrive.', 'too_many_active');

  return db.transaction(async (tx) => {
    // Two orders sent together must not spend the same points.
    if (input.usePoints) await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [customer.id]);
    const cart = await priceCart(tx, {
      restaurantId: input.restaurantId,
      lines: input.lines,
      couponCode: input.couponCode,
      customerId: customer.id,
      settings,
      lockCoupon: true,
      usePoints: input.usePoints,
    });
    const { restaurant, bill } = cart;
    if (!restaurant.is_open) throw conflict(`${restaurant.name} is closed right now.`, 'restaurant_closed');
    if (cart.couponMessage) throw conflict(cart.couponMessage, 'coupon_invalid');
    if (bill.subtotal < restaurant.min_order) {
      throw conflict(`The minimum order for ${restaurant.name} is ₹${restaurant.min_order / 100}.`, 'below_minimum');
    }
    const problem = deliveryProblem(settings, restaurant, address);
    if (problem) throw conflict(problem, 'not_deliverable');
    // Never charge more (or less) than the customer saw on screen.
    if (bill.total !== input.expectedTotal) {
      throw conflict('Prices have changed. Please check the new bill and place the order again.', 'price_changed');
    }

    const firstStatus: OrderStatus = settings.orderApproval ? 'pending' : 'placed';
    const commissionPercent = restaurant.commission_percent ?? settings.defaultCommissionPercent;
    const [order] = await tx.query<{ id: number }>(
      `INSERT INTO orders (client_request_id, customer_id, restaurant_id, subtotal, discount, delivery_fee, platform_fee, tax, total,
         coupon_code, payment_method, commission_percent, commission_amount, address, instructions, delivery_otp, eta_minutes, pickup_otp, points_used, status, approved_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17,$18,$19,$20,CASE WHEN $20 = 'placed' THEN now() END)
       ON CONFLICT (customer_id, client_request_id) DO NOTHING
       RETURNING id`,
      [
        input.clientRequestId,
        customer.id,
        restaurant.id,
        bill.subtotal,
        bill.discount,
        bill.deliveryFee,
        bill.platformFee,
        bill.tax,
        bill.total,
        cart.couponCode,
        input.paymentMethod,
        commissionPercent,
        percentOf(bill.subtotal, commissionPercent),
        JSON.stringify(address),
        input.instructions,
        code4(),
        restaurant.delivery_minutes,
        code4(),
        bill.pointsUsed,
        firstStatus,
      ],
    );
    if (!order) return { orderId: (await findByRequestId(tx, customer.id, input.clientRequestId))!, created: false };

    for (const line of cart.lines) {
      await tx.query(
        `INSERT INTO order_items (order_id, menu_item_id, name, is_veg, unit_price, quantity, options, line_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
        [order.id, line.menuItemId, line.name, line.isVeg, line.unitPrice, line.quantity, JSON.stringify(line.options), line.lineTotal],
      );
    }
    await spendPoints(tx, customer.id, bill.pointsUsed, order.id);
    await addEvent(tx, order.id, firstStatus, { id: customer.id, role: 'customer' });
    return { orderId: order.id, created: true };
  });
}

// ---------- Changing status ----------

const TIMESTAMP_COLUMN: Partial<Record<OrderStatus, string>> = {
  placed: 'approved_at',
  accepted: 'accepted_at',
  ready: 'ready_at',
  picked_up: 'picked_up_at',
  delivered: 'delivered_at',
  cancelled: 'cancelled_at',
  rejected: 'cancelled_at',
};

/** The statuses a hand-over can happen from. Codes prove the hand-over, so the kitchen steps may be skipped. */
const HANDOVER_FROM: Partial<Record<OrderStatus, readonly OrderStatus[]>> = {
  picked_up: ['accepted', 'preparing', 'ready'],
  delivered: ['picked_up'],
};

const isStaff = (role: Role) => role === 'admin' || role === 'owner';

/**
 * Checks the code for a pickup or delivery and says how the hand-over was proven.
 *   Pickup:   the rider types the restaurant's pickup code, or the restaurant types the rider's code.
 *   Delivery: the rider types the customer's delivery code, or the customer types the rider's code.
 * Cash orders need no code: the rider confirms both, and the restaurant can confirm the pickup.
 * Admins can confirm without a code (they must give a reason). A few wrong tries lock the step for 15 minutes.
 */
async function checkHandover(
  db: Queryable,
  order: OrderRow,
  to: 'picked_up' | 'delivered',
  viewer: Viewer,
  code: string | undefined,
): Promise<HandoverMethod> {
  if (isStaff(viewer.role)) return 'admin';
  if (!needsCodes(order.payment_method)) {
    if (viewer.role === 'rider' || (viewer.role === 'restaurant' && to === 'picked_up')) return 'button';
    throw conflict('The rider confirms the delivery of a cash order.', 'no_code_needed');
  }
  const step = to === 'picked_up' ? 'pickup' : 'delivery';
  let expected: string;
  let method: HandoverMethod;
  let wrong: string;
  if (to === 'picked_up' && viewer.role === 'rider') {
    [expected, method, wrong] = [
      order.pickup_otp,
      'pickup_code',
      'Wrong pickup code. Ask the restaurant for the 4-digit pickup code on their order screen.',
    ];
  } else if (to === 'picked_up' && viewer.role === 'restaurant') {
    [expected, method, wrong] = [order.rider_code, 'rider_code', 'Wrong code. Ask the rider for the 4-digit code shown in their app.'];
  } else if (to === 'delivered' && viewer.role === 'rider') {
    [expected, method, wrong] = [
      order.delivery_otp,
      'delivery_code',
      'Wrong delivery code. Ask the customer for the 4-digit code shown in their app.',
    ];
  } else if (to === 'delivered' && viewer.role === 'customer') {
    if (order.status !== 'picked_up') throw conflict('You can confirm only after the rider has picked up your food.', 'not_picked_up');
    [expected, method, wrong] = [order.rider_code, 'rider_code', 'Wrong code. Ask the rider for the 4-digit code shown in their app.'];
  } else {
    throw forbidden();
  }
  if (!order.rider_id || !expected) throw conflict('No delivery rider is assigned to this order yet.', 'no_rider');
  if (!/^\d{4}$/.test(code ?? '')) throw badRequest('Enter the 4-digit code.');
  await rateLimit(db, `code:${step}:${order.id}`, CODE_ATTEMPTS, 900);
  if (code !== expected) {
    await addEvent(db, order.id, order.status, viewer, `Wrong ${step} code typed by the ${ROLE_LABELS[viewer.role].toLowerCase()}`, {
      kind: 'wrong_code',
    });
    throw badRequest(wrong);
  }
  return method;
}

export async function changeOrderStatus(
  db: Db,
  input: {
    orderId: number;
    to: OrderStatus;
    viewer: Viewer;
    reason?: string;
    code?: string;
  },
): Promise<void> {
  const { orderId, to, viewer } = input;
  const [current] = await db.query<OrderRow>('SELECT * FROM orders WHERE id = $1', [orderId]);
  if (!current || !canSee(current, viewer)) throw notFound('Order');
  if (current.status === to) return; // A double click or retry: nothing to do.

  let reason = input.reason?.trim() ?? '';
  if ((to === 'cancelled' || to === 'rejected') && !reason) {
    if (viewer.role !== 'customer') throw badRequest('Please give a reason.');
    reason = 'Cancelled by customer';
  }
  const handover = to === 'picked_up' || to === 'delivered';
  if (to === 'delivered' && viewer.role === 'customer' && current.status !== 'picked_up') {
    throw conflict('You can confirm only after the rider has picked up your food.', 'not_picked_up');
  }
  if (handover && !HANDOVER_FROM[to]!.includes(current.status)) {
    throw conflict(`This order is "${STATUS_LABELS[current.status]}" and cannot be changed to "${STATUS_LABELS[to]}".`, 'invalid_transition');
  }
  if (handover && !current.rider_id) throw conflict('Assign a delivery rider first.', 'no_rider');
  const method = handover ? await checkHandover(db, current, to, viewer, input.code) : null;
  if (method === 'admin' && !reason) throw badRequest('Please give a reason, such as "Rider could not enter the code".');

  const settings = await getSettings(db);
  const position = current.rider_id && handover ? await riderPosition(db, current.rider_id) : { lat: null, lng: null };
  await db.transaction(async (tx) => {
    const [order] = await tx.query<OrderRow>('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!order) throw notFound('Order');
    if (order.status === to) return;
    const allowed = handover ? HANDOVER_FROM[to]!.includes(order.status) : canTransition(order.status, to, viewer.role);
    if (!allowed) {
      throw conflict(`This order is "${STATUS_LABELS[order.status]}" and cannot be changed to "${STATUS_LABELS[to]}".`, 'invalid_transition');
    }

    const sets = ['status = $2', 'updated_at = now()'];
    const values: unknown[] = [orderId, to];
    const set = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };
    const timestamp = TIMESTAMP_COLUMN[to];
    if (timestamp) sets.push(`${timestamp} = now()`);
    let note = to === 'placed' ? 'Approved and sent to the restaurant' : reason;
    if (to === 'picked_up') {
      set('pickup_method', method);
      // Picking up means the rider was at the restaurant, even if GPS missed it.
      sets.push('reached_restaurant_at = COALESCE(reached_restaurant_at, now())');
      note = method === 'admin' ? `Marked picked up by an admin: ${reason}` : `Picked up. ${PICKUP_METHOD_LABELS[method!]}.`;
    }
    if (to === 'delivered') {
      set('delivery_method', method);
      set('payment_status', 'paid');
      set('rider_payout', order.rider_id ? settings.riderPayoutPerDelivery : 0);
      sets.push('reached_customer_at = COALESCE(reached_customer_at, now())');
      note = method === 'admin' ? `Marked delivered by an admin: ${reason}` : `Delivered. ${DELIVERY_METHOD_LABELS[method!]}.`;
    }
    if (to === 'cancelled' || to === 'rejected') {
      set('cancel_reason', reason);
      set('cancelled_by_role', viewer.role);
    }
    await tx.query(`UPDATE orders SET ${sets.join(', ')} WHERE id = $1`, values);
    if (to === 'cancelled' || to === 'rejected') await returnPoints(tx, order.customer_id, order.points_used, orderId);
    if (to === 'delivered') await rewardFirstDelivery(tx, order.customer_id, orderId, settings);
    await addEvent(tx, orderId, to, viewer, note, handover ? position : {});
  });
}

// ---------- Riders ----------

export async function claimOrder(db: Db, riderId: number, orderId: number): Promise<void> {
  const settings = await getSettings(db);
  if (!settings.riderSelfAssign)
    throw conflict('Orders are assigned to riders by the admin. New orders will appear here when you are assigned.', 'self_assign_off');
  await db.transaction(async (tx) => {
    // Locking the rider's row stops two quick taps from taking more than allowed.
    const [profile] = await tx.query<{
      is_online: boolean;
      break_started_at: Date | null;
      lat: number | null;
      lng: number | null;
    }>('SELECT is_online, break_started_at, lat, lng FROM rider_profiles WHERE user_id = $1 FOR UPDATE', [riderId]);
    if (!profile?.is_online) throw conflict('Go online before taking orders.', 'offline');
    if (profile.break_started_at) throw conflict('You are on a break. End your break to take orders.', 'on_break');
    const [busy] = await tx.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM orders WHERE rider_id = $1 AND status = ANY($2::text[])', [
      riderId,
      RIDER_ACTIVE_STATUSES,
    ]);
    if (busy!.count >= LIMITS.maxActiveDeliveriesPerRider) {
      throw conflict(`Finish a delivery first. You can carry ${LIMITS.maxActiveDeliveriesPerRider} orders at a time.`, 'rider_busy');
    }
    const [taken] = await tx.query<{ status: OrderStatus }>(
      `UPDATE orders SET rider_id = $1, rider_code = $4, rider_assigned_at = now(), reached_restaurant_at = NULL,
         assigned_from_lat = $5, assigned_from_lng = $6, updated_at = now()
       WHERE id = $2 AND rider_id IS NULL AND status = ANY($3::text[]) RETURNING status`,
      [riderId, orderId, RIDER_CLAIMABLE_STATUSES, code4(), profile.lat, profile.lng],
    );
    if (!taken) throw conflict('This order is no longer available.', 'order_unavailable');
    await addEvent(tx, orderId, taken.status, { id: riderId, role: 'rider' }, 'Rider took the order', {
      kind: 'rider_assigned',
      lat: profile.lat,
      lng: profile.lng,
    });
  });
}

/** Assigns, changes or removes the rider of an order (admins). The new rider gets a new rider code. */
export async function assignRider(db: Db, orderId: number, riderId: number | null, actor: Viewer, reason = ''): Promise<void> {
  await db.transaction(async (tx) => {
    const [order] = await tx.query<
      OrderRow & {
        r_lat: number | null;
        r_lng: number | null;
        current_rider: string | null;
      }
    >(
      `SELECT o.*, r.lat AS r_lat, r.lng AS r_lng, u.name AS current_rider
       FROM orders o JOIN restaurants r ON r.id = o.restaurant_id LEFT JOIN users u ON u.id = o.rider_id
       WHERE o.id = $1 FOR UPDATE OF o`,
      [orderId],
    );
    if (!order) throw notFound('Order');
    if (!isActiveStatus(order.status)) throw conflict('This order is already finished.');
    if (order.rider_id === riderId) return;
    const why = reason.trim() ? `: ${reason.trim()}` : '';

    if (riderId === null) {
      if (order.status === 'picked_up') throw conflict('The food is already with the rider. Assign another rider instead.');
      await tx.query(
        `UPDATE orders SET rider_id = NULL, rider_code = '', rider_assigned_at = NULL, reached_restaurant_at = NULL,
           assigned_from_lat = NULL, assigned_from_lng = NULL, updated_at = now() WHERE id = $1`,
        [orderId],
      );
      await addEvent(tx, orderId, order.status, actor, `${order.current_rider ?? 'Rider'} removed from the order${why}`, {
        kind: 'rider_removed',
        previousRiderId: order.rider_id,
      });
      return;
    }

    if (!canAssignRider(order.status))
      throw conflict('The restaurant has not accepted this order yet. Assign a rider after it accepts.', 'not_accepted');

    const [rider] = await tx.query<{
      name: string;
      is_online: boolean | null;
      break_started_at: Date | null;
      lat: number | null;
      lng: number | null;
    }>(
      `SELECT u.name, p.is_online, p.break_started_at, p.lat, p.lng FROM users u LEFT JOIN rider_profiles p ON p.user_id = u.id
       WHERE u.id = $1 AND u.role = 'rider' AND u.status = 'active'`,
      [riderId],
    );
    if (!rider) throw notFound('Rider');
    if (!rider.is_online) throw conflict(`${rider.name} is offline. Choose a rider who is online.`, 'offline');
    if (rider.break_started_at) throw conflict(`${rider.name} is on a break. Choose another rider.`, 'on_break');

    const pickedUp = order.status === 'picked_up';
    await tx.query(
      `UPDATE orders SET rider_id = $2, rider_code = $3, rider_assigned_at = now(), assigned_from_lat = $4, assigned_from_lng = $5,
         reached_restaurant_at = CASE WHEN $6 THEN reached_restaurant_at ELSE NULL END,
         reached_customer_at = NULL, updated_at = now()
       WHERE id = $1`,
      [orderId, riderId, code4(), rider.lat, rider.lng, pickedUp],
    );
    const km = distanceBetween(rider, { lat: order.r_lat, lng: order.r_lng });
    const away = km === null ? '' : `, ${km} km from the restaurant`;
    const note = order.rider_id
      ? `Rider changed from ${order.current_rider ?? 'another rider'} to ${rider.name}${away}${why}`
      : `Assigned to ${rider.name}${away}${why}`;
    await addEvent(tx, orderId, order.status, actor, note, {
      kind: order.rider_id ? 'rider_reassigned' : 'rider_assigned',
      previousRiderId: order.rider_id,
      lat: rider.lat,
      lng: rider.lng,
    });
  });
}

/** Records that the rider reached the restaurant or the customer (by GPS, or the rider's button). */
export async function markReached(
  db: Queryable,
  input: {
    orderId: number;
    riderId: number;
    where: 'restaurant' | 'customer';
    how: 'gps' | 'button';
    lat: number | null;
    lng: number | null;
  },
): Promise<boolean> {
  const column = input.where === 'restaurant' ? 'reached_restaurant_at' : 'reached_customer_at';
  const statuses: OrderStatus[] = input.where === 'restaurant' ? ['accepted', 'preparing', 'ready'] : ['picked_up'];
  const [row] = await db.query<{ status: OrderStatus }>(
    `UPDATE orders SET ${column} = now(), updated_at = now()
     WHERE id = $1 AND rider_id = $2 AND ${column} IS NULL AND status = ANY($3::text[]) RETURNING status`,
    [input.orderId, input.riderId, statuses],
  );
  if (!row) return false;
  const place = input.where === 'restaurant' ? 'the restaurant' : "the customer's address";
  await addEvent(
    db,
    input.orderId,
    row.status,
    { id: input.riderId, role: 'rider' },
    `Rider reached ${place}${input.how === 'gps' ? ' (GPS)' : ''}`,
    {
      kind: input.where === 'restaurant' ? 'reached_restaurant' : 'reached_customer',
      lat: input.lat,
      lng: input.lng,
    },
  );
  return true;
}

/**
 * Called with every location a rider's phone sends: keeps the path of each order
 * they carry (at most one point every 15 seconds) and notices when they arrive.
 */
export async function trackRider(db: Queryable, riderId: number, lat: number, lng: number): Promise<void> {
  const orders = await db.query<{
    id: number;
    status: OrderStatus;
    r_lat: number | null;
    r_lng: number | null;
    address: DeliveryAddress;
    reached_restaurant_at: Date | null;
    reached_customer_at: Date | null;
  }>(
    `SELECT o.id, o.status, r.lat AS r_lat, r.lng AS r_lng, o.address, o.reached_restaurant_at, o.reached_customer_at
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.rider_id = $1 AND o.status = ANY($2::text[])`,
    [riderId, RIDER_ACTIVE_STATUSES],
  );
  const here = { lat, lng };
  for (const order of orders) {
    await db.query(
      `INSERT INTO rider_trail (order_id, rider_id, lat, lng)
       SELECT $1, $2, $3, $4
       WHERE NOT EXISTS (SELECT 1 FROM rider_trail WHERE order_id = $1 AND created_at > now() - interval '15 seconds')`,
      [order.id, riderId, lat, lng],
    );
    if (order.status !== 'picked_up' && !order.reached_restaurant_at) {
      const km = distanceBetween(here, { lat: order.r_lat, lng: order.r_lng });
      if (km !== null && km <= REACHED_RADIUS_KM)
        await markReached(db, {
          orderId: order.id,
          riderId,
          where: 'restaurant',
          how: 'gps',
          lat,
          lng,
        });
    }
    if (order.status === 'picked_up' && !order.reached_customer_at) {
      const km = distanceBetween(here, order.address);
      if (km !== null && km <= REACHED_RADIUS_KM)
        await markReached(db, {
          orderId: order.id,
          riderId,
          where: 'customer',
          how: 'gps',
          lat,
          lng,
        });
    }
  }
}

// ---------- Reading orders ----------

interface ListRow {
  id: number;
  order_no: string;
  status: OrderStatus;
  placed_at: Date;
  restaurant_id: number;
  restaurant_name: string;
  slug: string;
  image_url: string;
  cuisines: string[];
  total: number;
  payment_method: string;
  payment_status: string;
  rider_id: number | null;
  customer_name: string;
  rider_name: string | null;
  has_review: boolean;
  item_count: number;
  items_summary: string | null;
}

/**
 * `where` uses the aliases o (orders), r (restaurant), c (customer) and
 * numbered parameters starting at $1.
 */
export async function listOrders(
  db: Queryable,
  options: {
    where: string;
    params: unknown[];
    limit: number;
    offset: number;
    /** Which amount to show: customers and owners see the bill total, restaurants their food total, admins nothing. */
    amount: 'total' | 'subtotal' | 'hidden';
  },
): Promise<Page<OrderListItem>> {
  const { where, params, limit, offset } = options;
  const base = `FROM orders o
    JOIN restaurants r ON r.id = o.restaurant_id
    JOIN users c ON c.id = o.customer_id
    LEFT JOIN users rd ON rd.id = o.rider_id
    WHERE ${where}`;

  const rows = await db.query<ListRow>(
    `SELECT o.id, o.status, o.placed_at, o.restaurant_id, o.order_no, o.${options.amount === 'subtotal' ? 'subtotal' : 'total'} AS total,
       o.payment_method, o.payment_status, o.rider_id,
       r.name AS restaurant_name, r.slug, r.image_url, r.cuisines, c.name AS customer_name, rd.name AS rider_name,
       EXISTS (SELECT 1 FROM reviews rv WHERE rv.order_id = o.id) AS has_review,
       (SELECT COALESCE(SUM(quantity), 0)::int FROM order_items WHERE order_id = o.id) AS item_count,
       (SELECT string_agg(quantity || ' × ' || name, ', ' ORDER BY id) FROM order_items WHERE order_id = o.id) AS items_summary
     ${base}
     ORDER BY o.placed_at DESC, o.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset],
  );
  const [count] = await db.query<{ total: number }>(`SELECT COUNT(*)::int AS total ${base}`, params);

  return {
    total: count!.total,
    items: rows.map((row) => ({
      id: row.id,
      orderNo: row.order_no,
      status: row.status,
      placedAt: iso(row.placed_at)!,
      restaurantId: row.restaurant_id,
      restaurantName: row.restaurant_name,
      restaurantSlug: row.slug,
      restaurantImageUrl: row.image_url,
      restaurantCuisines: row.cuisines,
      itemsSummary: row.items_summary ?? '',
      itemCount: row.item_count,
      customerName: row.customer_name,
      riderId: row.rider_id,
      riderName: row.rider_name,
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      hasReview: row.has_review,
      total: options.amount === 'hidden' ? null : row.total,
    })),
  };
}

type DetailRow = OrderRow & {
  r_slug: string;
  r_name: string;
  r_phone: string;
  r_address: string;
  r_city: string;
  r_lat: number | null;
  r_lng: number | null;
  r_image: string;
  c_name: string;
  c_phone: string;
  rd_name: string | null;
  rd_phone: string | null;
  vehicle_number: string | null;
  rp_lat: number | null;
  rp_lng: number | null;
  photo_url: string | null;
  heading: number | null;
  location_updated_at: Date | null;
};

export async function getOrderDetail(db: Queryable, orderId: number, viewer: Viewer): Promise<OrderDetail> {
  const [row] = await db.query<DetailRow>(
    `SELECT o.*, r.slug AS r_slug, r.name AS r_name, r.phone AS r_phone, r.address AS r_address, r.city AS r_city,
       r.lat AS r_lat, r.lng AS r_lng, r.image_url AS r_image, c.name AS c_name, c.phone AS c_phone,
       rd.name AS rd_name, rd.phone AS rd_phone, rp.vehicle_number, rp.lat AS rp_lat, rp.lng AS rp_lng, rp.photo_url, rp.heading, rp.location_updated_at
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     JOIN users c ON c.id = o.customer_id
     LEFT JOIN users rd ON rd.id = o.rider_id
     LEFT JOIN rider_profiles rp ON rp.user_id = o.rider_id
     WHERE o.id = $1`,
    [orderId],
  );
  if (!row || !canSee(row, viewer)) throw notFound('Order');

  const items = await db.query<{
    menu_item_id: number | null;
    name: string;
    is_veg: boolean;
    unit_price: number;
    quantity: number;
    options: string[];
    line_total: number;
  }>('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [orderId]);
  const events = await db.query<{
    status: OrderStatus;
    kind: EventKind;
    note: string;
    created_at: Date;
    lat: number | null;
    lng: number | null;
    actor_role: Role | null;
    actor_name: string | null;
  }>(
    `SELECT e.status, e.kind, e.note, e.created_at, e.lat, e.lng, e.actor_role, u.name AS actor_name
     FROM order_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.order_id = $1 ORDER BY e.id`,
    [orderId],
  );
  const [review] = await db.query<{ id: number; rating: number; rider_rating: number | null; comment: string; created_at: Date }>(
    'SELECT id, rating, rider_rating, comment, created_at FROM reviews WHERE order_id = $1',
    [orderId],
  );

  const role = viewer.role;
  const active = isActiveStatus(row.status);
  const staff = isStaff(role);
  const codes = needsCodes(row.payment_method);
  const trail = staff
    ? await db.query<{ lat: number; lng: number; created_at: Date }>(
        'SELECT lat, lng, created_at FROM rider_trail WHERE order_id = $1 ORDER BY created_at LIMIT 2000',
        [orderId],
      )
    : null;
  const lines: OrderLine[] = items.map((item) => ({
    menuItemId: item.menu_item_id,
    name: item.name,
    isVeg: item.is_veg,
    unitPrice: item.unit_price,
    quantity: item.quantity,
    options: item.options,
    lineTotal: item.line_total,
  }));

  // Each role sees only the part of the bill that concerns it.
  const fullBill: Bill = {
    subtotal: row.subtotal,
    discount: row.discount,
    deliveryFee: row.delivery_fee,
    platformFee: row.platform_fee,
    tax: row.tax,
    total: row.total,
    pointsUsed: row.points_used,
  };
  const noFees = { discount: 0, deliveryFee: 0, platformFee: 0, tax: 0, pointsUsed: 0 };
  const bill =
    role === 'restaurant'
      ? { ...noFees, subtotal: row.subtotal, total: row.subtotal }
      : role === 'rider'
        ? { ...noFees, subtotal: row.total, total: row.total }
        : fullBill;

  const address: DeliveryAddress =
    role === 'restaurant'
      ? {
          label: '',
          recipientName: row.c_name,
          phone: '',
          line1: '',
          line2: '',
          landmark: '',
          city: row.address.city,
          pincode: row.address.pincode,
          lat: null,
          lng: null,
        }
      : role === 'rider' && !active
        ? { ...row.address, phone: '', lat: null, lng: null }
        : row.address;

  return {
    id: row.id,
    orderNo: row.order_no,
    needsCodes: codes,
    status: row.status,
    placedAt: iso(row.placed_at)!,
    etaMinutes: row.eta_minutes,
    cancelReason: row.cancel_reason,
    cancelledByRole: row.cancelled_by_role,
    restaurant: {
      id: row.restaurant_id,
      slug: row.r_slug,
      name: row.r_name,
      phone: row.r_phone,
      address: row.r_address,
      city: row.r_city,
      lat: row.r_lat,
      lng: row.r_lng,
      imageUrl: row.r_image,
    },
    customer: {
      name: row.c_name,
      phone: staff || (role === 'rider' && active) || role === 'customer' ? row.c_phone : '',
    },
    rider: row.rider_id
      ? {
          id: row.rider_id,
          name: row.rd_name ?? '',
          phone: staff || active ? (row.rd_phone ?? '') : '',
          vehicleNumber: row.vehicle_number ?? '',
          photoUrl: row.photo_url ?? '',
          // Customers see the rider on the map only once the food is with them.
          lat: staff || (role === 'customer' && row.status === 'picked_up') ? row.rp_lat : null,
          lng: staff || (role === 'customer' && row.status === 'picked_up') ? row.rp_lng : null,
          heading: staff || (role === 'customer' && row.status === 'picked_up') ? row.heading : null,
          locationUpdatedAt: iso(row.location_updated_at),
        }
      : null,
    address,
    instructions: row.instructions,
    items: lines,
    bill,
    couponCode: role === 'restaurant' || role === 'rider' ? null : row.coupon_code,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    // Each side sees only its own code: the other side has to say it out loud at the hand-over.
    deliveryOtp: codes && ((role === 'customer' && active) || staff) ? row.delivery_otp : null,
    pickupCode: codes && ((role === 'restaurant' && active && row.status !== 'picked_up') || staff) ? row.pickup_otp || null : null,
    riderCode: codes && ((role === 'rider' && active) || staff) ? row.rider_code || null : null,
    pickupMethod: row.pickup_method,
    deliveryMethod: row.delivery_method,
    milestones: milestonesOf(row),
    assignedFrom:
      staff && row.assigned_from_lat !== null && row.assigned_from_lng !== null ? { lat: row.assigned_from_lat, lng: row.assigned_from_lng } : null,
    trail: trail ? trail.map((p) => ({ lat: p.lat, lng: p.lng, at: iso(p.created_at)! })) : null,
    events: events
      .map((event) => ({
        status: event.status,
        kind: event.kind,
        // Others see the plain steps; staff also see wrong codes, who did what and where.
        note: event.note,
        at: iso(event.created_at)!,
        by: staff && event.actor_role ? `${event.actor_name ?? 'Someone'} (${ROLE_LABELS[event.actor_role].toLowerCase()})` : '',
        lat: staff ? event.lat : null,
        lng: staff ? event.lng : null,
      }))
      .filter((event) => staff || event.kind !== 'wrong_code'),
    review: review
      ? {
          id: review.id,
          orderId,
          rating: review.rating,
          riderRating: review.rider_rating,
          comment: review.comment,
          customerName: row.c_name,
          createdAt: iso(review.created_at)!,
        }
      : null,
  };
}

function milestonesOf(row: OrderRow): OrderMilestones {
  return {
    placedAt: iso(row.placed_at)!,
    approvedAt: iso(row.approved_at),
    acceptedAt: iso(row.accepted_at),
    readyAt: iso(row.ready_at),
    riderAssignedAt: iso(row.rider_assigned_at),
    reachedRestaurantAt: iso(row.reached_restaurant_at),
    pickedUpAt: iso(row.picked_up_at),
    reachedCustomerAt: iso(row.reached_customer_at),
    deliveredAt: iso(row.delivered_at),
    cancelledAt: iso(row.cancelled_at),
  };
}

// ---------- Admin live board ----------

/** A rider's location counts as lost when it is older than this. */
const STALE_LOCATION_SECONDS = LIMITS.riderLocationMaxAgeSeconds;

interface RiderRow {
  id: number;
  name: string;
  phone: string;
  vehicle_number: string | null;
  is_online: boolean | null;
  break_started_at: Date | null;
  lat: number | null;
  lng: number | null;
  location_updated_at: Date | null;
  photo_url: string | null;
  heading: number | null;
  speed_kmh: number | null;
  orders: RiderTask[];
  delivered_today: number;
}

/** Every approved rider with the orders they have now and how many they delivered today. $1 = statuses in progress, $2 = time zone. */
const RIDER_SELECT = `SELECT u.id, u.name, u.phone, p.vehicle_number, p.is_online, p.break_started_at, p.lat, p.lng, p.location_updated_at,
    p.photo_url, p.heading, p.speed_kmh,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'orderNo', o.order_no, 'status', o.status,
        'restaurantName', r.name, 'restaurantLat', r.lat, 'restaurantLng', r.lng,
        'customerName', c.name, 'customerLat', o.address->'lat', 'customerLng', o.address->'lng',
        'reachedRestaurant', o.reached_restaurant_at IS NOT NULL, 'reachedCustomer', o.reached_customer_at IS NOT NULL) ORDER BY o.id)
      FROM orders o JOIN restaurants r ON r.id = o.restaurant_id JOIN users c ON c.id = o.customer_id
      WHERE o.rider_id = u.id AND o.status = ANY($1::text[])), '[]'::jsonb) AS orders,
    (SELECT COUNT(*) FROM orders o WHERE o.rider_id = u.id AND o.status = 'delivered'
      AND o.delivered_at >= (date_trunc('day', now() AT TIME ZONE $2) AT TIME ZONE $2))::int AS delivered_today
  FROM users u LEFT JOIN rider_profiles p ON p.user_id = u.id
  WHERE u.role = 'rider' AND u.status = 'active'`;

function toLiveRider(row: RiderRow): LiveRider {
  const status: RiderStatus = !row.is_online ? 'offline' : row.break_started_at ? 'break' : 'online';
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    vehicleNumber: row.vehicle_number ?? '',
    status,
    lat: row.lat,
    lng: row.lng,
    locationUpdatedAt: iso(row.location_updated_at),
    photoUrl: row.photo_url ?? '',
    heading: row.heading,
    speedKmh: row.speed_kmh,
    orders: row.orders,
    deliveredToday: row.delivered_today,
  };
}

const minutesSince = (date: Date | null, now: number) => (date ? Math.floor((now - date.getTime()) / 60_000) : 0);

function warningFor(order: OrderRow, rider: LiveRider | null, now: number): string | null {
  if (order.status === 'pending') {
    const waited = minutesSince(order.placed_at, now);
    return waited < 3 ? 'Approve it, so the restaurant gets it' : `Waiting ${waited} min for your approval`;
  }
  const sent = order.approved_at ?? order.placed_at;
  if (order.status === 'placed' && minutesSince(sent, now) >= 5) {
    return `Waiting ${minutesSince(sent, now)} min for the restaurant to accept`;
  }
  if (!rider && order.status !== 'placed') return 'No rider assigned';
  if (rider) {
    const age = rider.locationUpdatedAt ? (now - Date.parse(rider.locationUpdatedAt)) / 1000 : Infinity;
    if (age > STALE_LOCATION_SECONDS) {
      return rider.locationUpdatedAt ? `Rider's location not updated for ${Math.floor(age / 60)} min` : 'Rider has not shared a location yet';
    }
  }
  if (order.status === 'ready' && minutesSince(order.ready_at, now) >= 10)
    return `Food ready ${minutesSince(order.ready_at, now)} min, not picked up`;
  if (order.status === 'picked_up' && minutesSince(order.picked_up_at, now) >= 40)
    return `On the way for ${minutesSince(order.picked_up_at, now)} min`;
  return null;
}

/** Every order in progress and every rider with their last location, for the admin dashboard. */
export async function liveBoard(db: Queryable): Promise<LiveBoard> {
  const { timezone } = await getSettings(db);
  const now = Date.now();
  const orders = await db.query<
    OrderRow & {
      r_name: string;
      r_phone: string;
      r_address: string;
      r_city: string;
      r_lat: number | null;
      r_lng: number | null;
      c_name: string;
      c_phone: string;
      item_count: number;
    }
  >(
    `SELECT o.*, r.name AS r_name, r.phone AS r_phone, r.address AS r_address, r.city AS r_city, r.lat AS r_lat, r.lng AS r_lng,
       c.name AS c_name, c.phone AS c_phone,
       (SELECT COALESCE(SUM(quantity), 0)::int FROM order_items WHERE order_id = o.id) AS item_count
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id JOIN users c ON c.id = o.customer_id
     WHERE o.status = ANY($1::text[]) ORDER BY o.placed_at`,
    [ACTIVE_ORDER_STATUSES],
  );
  const riderRows = await db.query<RiderRow>(RIDER_SELECT, [RIDER_ACTIVE_STATUSES, timezone]);
  const riders = new Map(riderRows.map((row) => [row.id, toLiveRider(row)]));
  const live: LiveOrder[] = orders.map((order) => {
    const rider = order.rider_id ? (riders.get(order.rider_id) ?? null) : null;
    const address = order.address;
    return {
      id: order.id,
      orderNo: order.order_no,
      status: order.status,
      restaurant: {
        id: order.restaurant_id,
        name: order.r_name,
        phone: order.r_phone,
        address: [order.r_address, order.r_city].filter(Boolean).join(', '),
        lat: order.r_lat,
        lng: order.r_lng,
      },
      customer: {
        name: order.c_name,
        phone: address.phone || order.c_phone,
        address: [address.line1, address.line2, address.landmark, address.city].filter(Boolean).join(', '),
        lat: address.lat,
        lng: address.lng,
      },
      rider,
      milestones: milestonesOf(order),
      itemCount: order.item_count,
      paymentMethod: order.payment_method,
      warning: warningFor(order, rider, now),
    };
  });
  // Orders that need attention first, then the oldest.
  live.sort((a, b) => Number(Boolean(b.warning)) - Number(Boolean(a.warning)));
  return {
    orders: live,
    riders: [...riders.values()].sort((a, b) => RIDER_RANK[a.status] - RIDER_RANK[b.status] || a.name.localeCompare(b.name)),
    generatedAt: new Date(now).toISOString(),
  };
}

const RIDER_RANK: Record<RiderStatus, number> = { online: 0, break: 1, offline: 2 };

/** One rider, as on the live board. */
export async function liveRider(db: Queryable, riderId: number): Promise<LiveRider> {
  const [row] = await db.query<RiderRow>(`${RIDER_SELECT} AND u.id = $3`, [RIDER_ACTIVE_STATUSES, (await getSettings(db)).timezone, riderId]);
  if (!row) throw notFound('Rider');
  return toLiveRider(row);
}

/** Riders an admin can assign to an order: online first, nearest to the restaurant first. */
export async function riderChoices(db: Queryable, orderId: number): Promise<RiderChoice[]> {
  const [order] = await db.query<{
    r_lat: number | null;
    r_lng: number | null;
  }>('SELECT r.lat AS r_lat, r.lng AS r_lng FROM orders o JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = $1', [orderId]);
  if (!order) throw notFound('Order');
  const rows = await db.query<RiderRow>(RIDER_SELECT, [RIDER_ACTIVE_STATUSES, (await getSettings(db)).timezone]);
  return rows
    .map((row) => ({
      ...toLiveRider(row),
      distanceKm: distanceBetween(row, { lat: order.r_lat, lng: order.r_lng }),
      activeOrders: row.orders.length,
    }))
    .sort(
      (a, b) =>
        RIDER_RANK[a.status] - RIDER_RANK[b.status] ||
        a.activeOrders - b.activeOrders ||
        (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
        a.name.localeCompare(b.name),
    );
}

/** The orders a rider has now, in a few words: sent back with every location, so the phone knows when to ring. */
export async function riderPings(db: Queryable, riderId: number): Promise<RiderPing[]> {
  return db.query<RiderPing>(
    `SELECT o.id, o.order_no AS "orderNo", o.status, r.name AS "restaurantName" FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.rider_id = $1 AND o.status = ANY($2::text[]) ORDER BY o.id`,
    [riderId, RIDER_ACTIVE_STATUSES],
  );
}
