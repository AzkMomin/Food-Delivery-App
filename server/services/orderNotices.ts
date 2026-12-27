// Notifications to the customer about their order (when they turned notifications on).
import { needsCodes, type Language } from '../../shared/constants.ts';
import type { CashHandover } from '../../shared/types.ts';
import { translator } from '../../shared/i18n/index.ts';
import type { Queryable } from '../db/types.ts';
import type { AppEnv } from '../env.ts';
import { sendPush } from './push.ts';

export type OrderNotice = 'accepted' | 'rider_assigned' | 'picked_up' | 'delivered' | 'cancelled';

export async function notifyCustomer(db: Queryable, env: AppEnv, orderId: number, notice: OrderNotice): Promise<void> {
  if (!env.push) return;
  try {
    const [order] = await db.query<{
      customer_id: number;
      language: Language;
      delivery_otp: string;
      payment_method: string;
      cancel_reason: string;
      restaurant: string;
      rider: string | null;
    }>(
      `SELECT o.customer_id, c.language, o.delivery_otp, o.payment_method, o.cancel_reason, r.name AS restaurant, u.name AS rider
       FROM orders o JOIN users c ON c.id = o.customer_id JOIN restaurants r ON r.id = o.restaurant_id LEFT JOIN users u ON u.id = o.rider_id WHERE o.id = $1`,
      [orderId],
    );
    if (!order) return;
    const tr = translator(order.language);
    const codes = needsCodes(order.payment_method);
    const rider = order.rider?.split(' ')[0] ?? tr('Your rider');
    const messages: Record<OrderNotice, { title: string; body: string }> = {
      accepted: {
        title: tr('Your order is confirmed 👨‍🍳'),
        body: tr('{0} accepted it and is preparing your food.', order.restaurant),
      },
      rider_assigned: {
        title: tr('{0} will deliver your order 🛵', rider),
        body: codes
          ? tr('Your delivery code is {0}. Tell it to {1} only when you have your food.', order.delivery_otp, rider)
          : tr('Open the app to follow your order.'),
      },
      picked_up: {
        title: tr('Your food is on the way 🛵'),
        body: codes
          ? tr('{0} has picked up your order. Your delivery code is {1}.', rider, order.delivery_otp)
          : tr('{0} has picked up your order.', rider),
      },
      cancelled: {
        title: tr('Your order was cancelled'),
        body: order.cancel_reason,
      },
      delivered: {
        title: tr('Delivered. Enjoy your meal! 😋'),
        body: tr('Tap to rate the food and the delivery.'),
      },
    };
    await sendPush(db, env, order.customer_id, {
      ...messages[notice],
      url: `/orders/${orderId}`,
      tag: `order-${orderId}`,
    });
  } catch (error) {
    // A notification must never break the order itself.
    console.warn('[push] order notice failed:', (error as Error).message);
  }
}

/** A new order for the restaurant: rings on the browsers and phones where it turned alerts on. */
export async function ringRestaurant(db: Queryable, env: AppEnv, orderId: number): Promise<void> {
  await ring(db, env, orderId, 'r.owner_user_id', (tr, order) => ({
    title: tr('New order #{0}', order.order_no),
    body: tr('Open the app to accept it.'),
    url: '/partner',
  }));
}

/** A new order: staff approve it first, or it goes straight to the restaurant (Owner > Settings). */
export async function newOrder(db: Queryable, env: AppEnv, orderId: number): Promise<void> {
  const [order] = await db.query<{ status: string; order_no: string; restaurant: string }>(
    'SELECT o.status, o.order_no, r.name AS restaurant FROM orders o JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = $1',
    [orderId],
  );
  if (order?.status !== 'pending') return ringRestaurant(db, env, orderId);
  await ringStaff(db, env, {
    title: `New order #${order.order_no}`,
    body: `For ${order.restaurant}. Approve it to send it to the restaurant.`,
    url: `/admin/orders/${orderId}`,
    tag: `approve-${orderId}`,
  });
}

/** Rings for every admin and owner who turned alerts on. */
export async function ringStaff(
  db: Queryable,
  env: AppEnv,
  message: { title: string; body: string; url: string; tag: string },
  roles: ('admin' | 'owner')[] = ['admin', 'owner'],
): Promise<void> {
  if (!env.push) return;
  try {
    const staff = await db.query<{ id: number }>(
      "SELECT id FROM users u WHERE role = ANY($1::text[]) AND status = 'active' AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u.id)",
      [roles],
    );
    await Promise.all(staff.map(({ id }) => sendPush(db, env, id, { ...message, ring: true })));
  } catch (error) {
    // A notification must never break what the person was doing.
    console.warn('[push] staff notice failed:', (error as Error).message);
  }
}

/** For the rider: a new order was given to them, or the food is ready. */
export async function ringRider(db: Queryable, env: AppEnv, orderId: number, what: 'new' | 'ready'): Promise<void> {
  await ring(db, env, orderId, 'o.rider_id', (tr, order) => ({
    title: what === 'new' ? tr('New order #{0} for you', order.order_no) : tr('Food is ready: order #{0}', order.order_no),
    body: tr('Pick up at {0}.', order.restaurant),
    url: '/rider',
  }));
}

async function ring(
  db: Queryable,
  env: AppEnv,
  orderId: number,
  person: 'r.owner_user_id' | 'o.rider_id',
  message: (tr: ReturnType<typeof translator>, order: { order_no: string; restaurant: string }) => { title: string; body: string; url: string },
): Promise<void> {
  if (!env.push) return;
  try {
    const [order] = await db.query<{ user_id: number; language: Language; order_no: string; restaurant: string }>(
      `SELECT u.id AS user_id, u.language, o.order_no, r.name AS restaurant
       FROM orders o JOIN restaurants r ON r.id = o.restaurant_id JOIN users u ON u.id = ${person} WHERE o.id = $1`,
      [orderId],
    );
    if (order) await sendPush(db, env, order.user_id, { ...message(translator(order.language), order), tag: `work-${orderId}`, ring: true });
  } catch (error) {
    // A notification must never break the order itself.
    console.warn('[push] ring failed:', (error as Error).message);
  }
}

/** Tells the rider what the office said about their cash. */
export async function sendHandoverAnswer(db: Queryable, env: AppEnv, handover: CashHandover): Promise<void> {
  if (!env.push) return;
  try {
    const [rider] = await db.query<{ language: Language }>('SELECT language FROM users WHERE id = $1', [handover.riderId]);
    const tr = translator(rider?.language);
    const amount = `₹${handover.amount / 100}`;
    await sendPush(db, env, handover.riderId, {
      title: handover.status === 'approved' ? tr('{0} received by the office', amount) : tr('The office declined your handover of {0}', amount),
      body: handover.status === 'approved' ? tr('Approved by {0}.', handover.decidedByName ?? '') : handover.decisionNote,
      url: '/rider/earnings',
      tag: `handover-${handover.id}`,
    });
  } catch (error) {
    console.warn('[push] handover answer failed:', (error as Error).message);
  }
}
