// Browser notifications (Web Push). Works in Chrome and Firefox on Android and
// computers, and on iPhone for the site added to the Home Screen (iOS 16.4+).
import webpush from 'web-push';
import type { Queryable } from '../db/types.ts';
import type { AppEnv } from '../env.ts';

export interface PushMessage {
  title: string;
  body: string;
  /** Opened when the notification is tapped. */
  url: string;
  /** A large picture (Android and computers). */
  image?: string;
  /** A newer message with the same tag replaces the older one. */
  tag?: string;
  /** New work for a rider or restaurant: stays on screen, long vibration, sent at once. */
  ring?: boolean;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function saveSubscription(db: Queryable, userId: number, sub: PushSubscriptionInput): Promise<void> {
  await db.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth],
  );
}

export async function deleteSubscription(db: Queryable, userId: number, endpoint: string): Promise<void> {
  await db.query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [userId, endpoint]);
}

/** Sends to every browser the person turned notifications on in. Returns how many got it. */
export async function sendPush(db: Queryable, env: AppEnv, userId: number, message: PushMessage): Promise<number> {
  if (!env.push) return 0;
  const vapid = env.push;
  const subs = await db.query<{
    id: number;
    endpoint: string;
    p256dh: string;
    auth: string;
  }>('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1', [userId]);
  let sent = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify(message),
        { vapidDetails: vapid, TTL: message.ring ? 600 : 60 * 60, urgency: message.ring ? 'high' : 'normal', timeout: 8000 },
      );
      sent += 1;
      await db.query('UPDATE push_subscriptions SET last_used_at = now() WHERE id = $1', [sub.id]);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      // 404 / 410: the person turned notifications off or the browser dropped the subscription.
      if (status === 404 || status === 410) await db.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]);
      else console.warn('[push] could not send:', status ?? (error as Error).message);
    }
  }
  return sent;
}
