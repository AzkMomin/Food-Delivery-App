// Notifications to the customer about their order (when they turned notifications on).
import type { Queryable } from '../db/types.ts';
import type { AppEnv } from '../env.ts';
import { sendPush } from './push.ts';

export type OrderNotice = 'accepted' | 'rider_assigned' | 'picked_up' | 'delivered';

export async function notifyCustomer(db: Queryable, env: AppEnv, orderId: number, notice: OrderNotice): Promise<void> {
  if (!env.push) return;
  try {
    const [order] = await db.query<{
      customer_id: number;
      delivery_otp: string;
      restaurant: string;
      rider: string | null;
    }>(
      `SELECT o.customer_id, o.delivery_otp, r.name AS restaurant, u.name AS rider
       FROM orders o JOIN restaurants r ON r.id = o.restaurant_id LEFT JOIN users u ON u.id = o.rider_id WHERE o.id = $1`,
      [orderId],
    );
    if (!order) return;
    const rider = order.rider?.split(' ')[0] ?? 'Your rider';
    const messages: Record<OrderNotice, { title: string; body: string }> = {
      accepted: {
        title: `${order.restaurant} accepted your order 👨‍🍳`,
        body: 'Your food is being prepared.',
      },
      rider_assigned: {
        title: `${rider} will deliver your order 🛵`,
        body: `Your delivery code is ${order.delivery_otp}. Tell it to ${rider} only when you have your food.`,
      },
      picked_up: {
        title: 'Your food is on the way 🛵',
        body: `${rider} has picked up your order. Your delivery code is ${order.delivery_otp}.`,
      },
      delivered: {
        title: 'Delivered. Enjoy your meal! 😋',
        body: 'Tap to rate the food and the delivery.',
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
