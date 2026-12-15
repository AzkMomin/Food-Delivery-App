// Everything that happens to an order: placing it, moving it through the
// kitchen and delivery, and showing it to each role with only what they need.
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  ACTIVE_ORDER_STATUSES,
  canTransition,
  isActiveStatus,
  LIMITS,
  RIDER_CLAIMABLE_STATUSES,
  STATUS_LABELS,
  type OrderStatus,
  type Role,
} from '../../shared/constants.ts';
import { percentOf } from '../../shared/money.ts';
import type { Bill, DeliveryAddress, OrderDetail, OrderLine, OrderListItem, Page } from '../../shared/types.ts';
import type { Db, Queryable } from '../db/types.ts';
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { zAmount, zId, zOptionalText } from '../lib/validate.ts';
import { cartLinesSchema, deliveryProblem, priceCart } from './pricing.ts';
import { getSettings } from './settings.ts';
import { iso } from './util.ts';

export interface OrderRow {
  id: number;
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
}

/** Who is looking at (or changing) an order. */
export interface Viewer {
  id: number;
  role: Role;
  restaurantId: number | null;
}

/** Statuses in which a rider is busy with an order. */
export const RIDER_ACTIVE_STATUSES: readonly OrderStatus[] = [...RIDER_CLAIMABLE_STATUSES, 'picked_up'];

export function canSee(order: Pick<OrderRow, 'customer_id' | 'restaurant_id' | 'rider_id'>, viewer: Viewer): boolean {
  switch (viewer.role) {
    case 'customer':
      return order.customer_id === viewer.id;
    case 'restaurant':
      return order.restaurant_id === viewer.restaurantId;
    case 'rider':
      return order.rider_id === viewer.id;
    case 'admin':
    case 'owner':
      return true;
  }
}

async function addEvent(db: Queryable, orderId: number, status: OrderStatus, actor: { id: number; role: Role }, note = '') {
  await db.query('INSERT INTO order_events (order_id, status, actor_id, actor_role, note) VALUES ($1, $2, $3, $4, $5)', [
    orderId,
    status,
    actor.id,
    actor.role,
    note,
  ]);
}

// ---------- Placing an order ----------

export const createOrderSchema = z.object({
  restaurantId: zId,
  lines: cartLinesSchema,
  addressId: zId,
  couponCode: z.string().trim().max(20).nullable().default(null),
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
    const cart = await priceCart(tx, {
      restaurantId: input.restaurantId,
      lines: input.lines,
      couponCode: input.couponCode,
      customerId: customer.id,
      settings,
      lockCoupon: true,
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

    const commissionPercent = restaurant.commission_percent ?? settings.defaultCommissionPercent;
    const [order] = await tx.query<{ id: number }>(
      `INSERT INTO orders (client_request_id, customer_id, restaurant_id, subtotal, discount, delivery_fee, platform_fee, tax, total,
         coupon_code, payment_method, commission_percent, commission_amount, address, instructions, delivery_otp, eta_minutes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17)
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
        String(randomInt(1000, 10000)),
        restaurant.delivery_minutes,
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
    await addEvent(tx, order.id, 'placed', { id: customer.id, role: 'customer' });
    return { orderId: order.id, created: true };
  });
}

// ---------- Changing status ----------

const TIMESTAMP_COLUMN: Partial<Record<OrderStatus, string>> = {
  accepted: 'accepted_at',
  ready: 'ready_at',
  picked_up: 'picked_up_at',
  delivered: 'delivered_at',
  cancelled: 'cancelled_at',
  rejected: 'cancelled_at',
};

export async function changeOrderStatus(
  db: Db,
  input: { orderId: number; to: OrderStatus; viewer: Viewer; reason?: string; otp?: string },
): Promise<void> {
  const { orderId, to, viewer } = input;
  const [current] = await db.query<OrderRow>('SELECT * FROM orders WHERE id = $1', [orderId]);
  if (!current || !canSee(current, viewer)) throw notFound('Order');

  // Riders prove the hand-over with the customer's 4-digit code, and only get a few tries.
  const needsOtp = to === 'delivered' && viewer.role === 'rider';
  if (needsOtp && current.status !== 'delivered') await rateLimit(db, `otp:${orderId}`, 8, 900);

  let reason = input.reason?.trim() ?? '';
  if ((to === 'cancelled' || to === 'rejected') && !reason) {
    if (viewer.role !== 'customer') throw badRequest('Please give a reason.');
    reason = 'Cancelled by customer';
  }

  const settings = await getSettings(db);
  await db.transaction(async (tx) => {
    const [order] = await tx.query<OrderRow>('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!order) throw notFound('Order');
    if (order.status === to) return; // A double click or retry: nothing to do.
    if (!canTransition(order.status, to, viewer.role)) {
      throw conflict(`This order is "${STATUS_LABELS[order.status]}" and cannot be changed to "${STATUS_LABELS[to]}".`, 'invalid_transition');
    }
    if (to === 'picked_up' && !order.rider_id) throw conflict('Assign a delivery rider first.', 'no_rider');
    if (needsOtp && input.otp !== order.delivery_otp) {
      throw badRequest('Wrong delivery code. Ask the customer for the 4-digit code shown in their app.');
    }

    const sets = ['status = $2', 'updated_at = now()'];
    const values: unknown[] = [orderId, to];
    const set = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };
    const timestamp = TIMESTAMP_COLUMN[to];
    if (timestamp) sets.push(`${timestamp} = now()`);
    if (to === 'delivered') {
      set('payment_status', 'paid');
      set('rider_payout', order.rider_id ? settings.riderPayoutPerDelivery : 0);
    }
    if (to === 'cancelled' || to === 'rejected') {
      set('cancel_reason', reason);
      set('cancelled_by_role', viewer.role);
    }
    await tx.query(`UPDATE orders SET ${sets.join(', ')} WHERE id = $1`, values);
    await addEvent(tx, orderId, to, viewer, reason);
  });
}

// ---------- Riders ----------

export async function claimOrder(db: Db, riderId: number, orderId: number): Promise<void> {
  await db.transaction(async (tx) => {
    // Locking the rider's row stops two quick taps from taking more than allowed.
    const [profile] = await tx.query<{ is_online: boolean }>('SELECT is_online FROM rider_profiles WHERE user_id = $1 FOR UPDATE', [riderId]);
    if (!profile?.is_online) throw conflict('Go online before taking orders.', 'offline');
    const [busy] = await tx.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM orders WHERE rider_id = $1 AND status = ANY($2::text[])',
      [riderId, RIDER_ACTIVE_STATUSES],
    );
    if (busy!.count >= LIMITS.maxActiveDeliveriesPerRider) {
      throw conflict(`Finish a delivery first. You can carry ${LIMITS.maxActiveDeliveriesPerRider} orders at a time.`, 'rider_busy');
    }
    const [taken] = await tx.query<{ status: OrderStatus }>(
      `UPDATE orders SET rider_id = $1, updated_at = now()
       WHERE id = $2 AND rider_id IS NULL AND status = ANY($3::text[]) RETURNING status`,
      [riderId, orderId, RIDER_CLAIMABLE_STATUSES],
    );
    if (!taken) throw conflict('This order is no longer available.', 'order_unavailable');
    await addEvent(tx, orderId, taken.status, { id: riderId, role: 'rider' }, 'Delivery rider assigned');
  });
}

export async function releaseOrder(db: Db, riderId: number, orderId: number): Promise<void> {
  await db.transaction(async (tx) => {
    const [released] = await tx.query<{ status: OrderStatus }>(
      `UPDATE orders SET rider_id = NULL, updated_at = now()
       WHERE id = $1 AND rider_id = $2 AND status = ANY($3::text[]) RETURNING status`,
      [orderId, riderId, RIDER_CLAIMABLE_STATUSES],
    );
    if (!released) throw conflict('This order can no longer be given back.');
    await addEvent(tx, orderId, released.status, { id: riderId, role: 'rider' }, 'Rider gave the order back');
  });
}

export async function assignRider(db: Db, orderId: number, riderId: number | null, actor: Viewer): Promise<void> {
  await db.transaction(async (tx) => {
    const [order] = await tx.query<OrderRow>('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!order) throw notFound('Order');
    if (!isActiveStatus(order.status)) throw conflict('This order is already finished.');
    if (riderId === null) {
      if (order.status === 'picked_up') throw conflict('The food is already with the rider. Assign another rider instead.');
    } else {
      const [rider] = await tx.query("SELECT id FROM users WHERE id = $1 AND role = 'rider' AND status = 'active'", [riderId]);
      if (!rider) throw notFound('Rider');
    }
    await tx.query('UPDATE orders SET rider_id = $2, updated_at = now() WHERE id = $1', [orderId, riderId]);
    await addEvent(tx, orderId, order.status, actor, riderId ? 'Delivery rider assigned' : 'Delivery rider removed');
  });
}

// ---------- Reading orders ----------

interface ListRow {
  id: number;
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
    `SELECT o.id, o.status, o.placed_at, o.restaurant_id, o.${options.amount === 'subtotal' ? 'subtotal' : 'total'} AS total,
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
  location_updated_at: Date | null;
};

export async function getOrderDetail(db: Queryable, orderId: number, viewer: Viewer): Promise<OrderDetail> {
  const [row] = await db.query<DetailRow>(
    `SELECT o.*, r.slug AS r_slug, r.name AS r_name, r.phone AS r_phone, r.address AS r_address, r.city AS r_city,
       r.lat AS r_lat, r.lng AS r_lng, r.image_url AS r_image, c.name AS c_name, c.phone AS c_phone,
       rd.name AS rd_name, rd.phone AS rd_phone, rp.vehicle_number, rp.lat AS rp_lat, rp.lng AS rp_lng, rp.location_updated_at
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
  const events = await db.query<{ status: OrderStatus; note: string; created_at: Date }>(
    'SELECT status, note, created_at FROM order_events WHERE order_id = $1 ORDER BY id',
    [orderId],
  );
  const [review] = await db.query<{ id: number; rating: number; rider_rating: number | null; comment: string; created_at: Date }>(
    'SELECT id, rating, rider_rating, comment, created_at FROM reviews WHERE order_id = $1',
    [orderId],
  );

  const role = viewer.role;
  const active = isActiveStatus(row.status);
  const staff = role === 'admin' || role === 'owner';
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
  };
  const noFees = { discount: 0, deliveryFee: 0, platformFee: 0, tax: 0 };
  const bill =
    role === 'restaurant'
      ? { ...noFees, subtotal: row.subtotal, total: row.subtotal }
      : role === 'rider'
        ? { ...noFees, subtotal: row.total, total: row.total }
        : fullBill;

  const address: DeliveryAddress =
    role === 'restaurant'
      ? { label: '', recipientName: row.c_name, phone: '', line1: '', line2: '', landmark: '', city: row.address.city, pincode: row.address.pincode, lat: null, lng: null }
      : role === 'rider' && !active
        ? { ...row.address, phone: '', lat: null, lng: null }
        : row.address;

  return {
    id: row.id,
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
          lat: staff || (role === 'customer' && active) ? row.rp_lat : null,
          lng: staff || (role === 'customer' && active) ? row.rp_lng : null,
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
    deliveryOtp: role === 'customer' && active ? row.delivery_otp : null,
    events: events.map((event) => ({ status: event.status, note: event.note, at: iso(event.created_at)! })),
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
