// "Refer a friend": each customer has a code. When someone new uses it, both get points after
// that friend's first order is delivered. One point pays for ₹1 of food.
import { randomInt } from 'node:crypto';
import type { PointsKind, Rewards, Settings } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import { badRequest, conflict } from '../lib/errors.ts';
import { iso } from './util.ts';

// No 0/O or 1/I/L, so a code can be read out on the phone.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

export async function pointsBalance(db: Queryable, userId: number): Promise<number> {
  const [row] = await db.query<{ balance: number }>('SELECT COALESCE(SUM(points), 0)::int AS balance FROM points_entries WHERE user_id = $1', [
    userId,
  ]);
  return row!.balance;
}

/** The customer's own code, made the first time it is needed. */
async function referralCode(db: Queryable, userId: number): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [row] = await db.query<{ referral_code: string | null }>(
      `UPDATE users SET referral_code = COALESCE(referral_code, $2)
       WHERE id = $1 AND (referral_code IS NOT NULL OR NOT EXISTS (SELECT 1 FROM users WHERE referral_code = $2))
       RETURNING referral_code`,
      [userId, newCode()],
    );
    if (row?.referral_code) return row.referral_code;
  }
  throw conflict('Something went wrong. Please try again.');
}

export async function rewardsOf(db: Queryable, userId: number, settings: Settings): Promise<Rewards> {
  const code = await referralCode(db, userId);
  const [facts] = await db.query<{ friends: number; used_code: boolean; orders: number }>(
    `SELECT (SELECT COUNT(*) FROM users f WHERE f.referred_by = u.id)::int AS friends, u.referred_by IS NOT NULL AS used_code,
       (SELECT COUNT(*) FROM orders WHERE customer_id = u.id)::int AS orders
     FROM users u WHERE u.id = $1`,
    [userId],
  );
  const entries = await db.query<{ id: number; points: number; kind: PointsKind; created_at: Date }>(
    'SELECT id, points, kind, created_at FROM points_entries WHERE user_id = $1 ORDER BY id DESC LIMIT 20',
    [userId],
  );
  return {
    code,
    balance: await pointsBalance(db, userId),
    friendsJoined: facts!.friends,
    canUseCode: !facts!.used_code && facts!.orders === 0,
    referrerPoints: settings.referrerPoints,
    friendPoints: settings.friendPoints,
    entries: entries.map((e) => ({ id: e.id, points: e.points, kind: e.kind, at: iso(e.created_at)! })),
  };
}

/** Links a new customer to the friend whose code they typed. Only before their first order, and only once. */
export async function useReferralCode(db: Queryable, userId: number, typed: string): Promise<void> {
  const code = typed.trim().toUpperCase();
  const [friend] = await db.query<{ id: number }>("SELECT id FROM users WHERE referral_code = $1 AND role = 'customer' AND status = 'active'", [
    code,
  ]);
  if (!friend) throw badRequest('This friend code is not correct.');
  if (friend.id === userId) throw badRequest('You cannot use your own code.');
  const [linked] = await db.query(
    `UPDATE users SET referred_by = $2
     WHERE id = $1 AND role = 'customer' AND referred_by IS NULL
       AND NOT EXISTS (SELECT 1 FROM orders WHERE customer_id = $1)
       AND NOT EXISTS (SELECT 1 FROM users WHERE id = $2 AND referred_by = $1)
     RETURNING id`,
    [userId, friend.id],
  );
  if (!linked) throw conflict('A friend code works only once, before your first order.');
}

async function addPoints(db: Queryable, userId: number, points: number, kind: PointsKind, orderId: number) {
  if (!points) return;
  await db.query('INSERT INTO points_entries (user_id, points, kind, order_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [
    userId,
    points,
    kind,
    orderId,
  ]);
}

export const spendPoints = (db: Queryable, userId: number, points: number, orderId: number) => addPoints(db, userId, -points, 'used', orderId);

/** The order was cancelled or rejected: the points it used come back. */
export const returnPoints = (db: Queryable, userId: number, points: number, orderId: number) => addPoints(db, userId, points, 'returned', orderId);

/** Called when an order is delivered: the friend's first one pays both people. */
export async function rewardFirstDelivery(db: Queryable, customerId: number, orderId: number, settings: Settings): Promise<void> {
  // The lock stops two orders finishing at the same moment from both counting as the first.
  const [customer] = await db.query<{ referred_by: number | null }>('SELECT referred_by FROM users WHERE id = $1 FOR UPDATE', [customerId]);
  if (!customer?.referred_by) return;
  const [before] = await db.query<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM orders WHERE customer_id = $1 AND status = 'delivered' AND id <> $2",
    [customerId, orderId],
  );
  if (before!.count > 0) return;
  await addPoints(db, customer.referred_by, settings.referrerPoints, 'referred', orderId);
  await addPoints(db, customerId, settings.friendPoints, 'welcome', orderId);
}
