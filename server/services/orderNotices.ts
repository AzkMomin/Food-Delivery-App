// Notifications to the customer about their order (when they turned notifications on).
import type { Language } from '../../shared/constants.ts';
import { translator } from '../../shared/i18n/index.ts';
import type { Queryable } from '../db/types.ts';
import type { AppEnv } from '../env.ts';
import { sendPush } from './push.ts';

export type OrderNotice = 'accepted' | 'rider_assigned' | 'picked_up' | 'delivered';

export async function notifyCustomer(db: Queryable, env: AppEnv, orderId: number, notice: OrderNotice): Promise<void> {
  if (!env.push) return;
  try {
    const [order] = await db.query<{
      customer_id: number;
      language: Language;
      delivery_otp: string;
      restaurant: string;
      rider: string | null;
    }>(
      `SELECT o.customer_id, c.language, o.delivery_otp, r.name AS restaurant, u.name AS rider
       FROM orders o JOIN users c ON c.id = o.customer_id JOIN restaurants r ON r.id = o.restaurant_id LEFT JOIN users u ON u.id = o.rider_id WHERE o.id = $1`,
      [orderId],
    );
    if (!order) return;
    const tr = translator(order.language);
    const rider = order.rider?.split(' ')[0] ?? tr('Your rider');
    const messages: Record<OrderNotice, { title: string; body: string }> = {
      accepted: {
        title: tr('{0} accepted your order 👨‍🍳', order.restaurant),
        body: tr('Your food is being prepared.'),
      },
      rider_assigned: {
        title: tr('{0} will deliver your order 🛵', rider),
        body: tr('Your delivery code is {0}. Tell it to {1} only when you have your food.', order.delivery_otp, rider),
      },
      picked_up: {
        title: tr('Your food is on the way 🛵'),
        body: tr('{0} has picked up your order. Your delivery code is {1}.', rider, order.delivery_otp),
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
