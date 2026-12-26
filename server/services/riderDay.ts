// A rider's day, minute by minute: logins, online and breaks, and every order step.
// Riders see their own day; admins and owners see everyone's.
import type { RiderActivityKind } from '../../shared/constants.ts';
import type { RiderDay, RiderDetail, RiderMoment } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import { cashInHand } from './handovers.ts';
import { liveRider } from './orders.ts';
import { today } from './reports.ts';
import { getSettings } from './settings.ts';
import { iso } from './util.ts';

export async function logRider(db: Queryable, riderId: number, kind: RiderActivityKind, device = ''): Promise<void> {
  await db.query('INSERT INTO rider_activity (rider_id, kind, device) VALUES ($1, $2, $3)', [riderId, kind, device]);
}

/** SQL: `column` falls on the day $3 in the time zone $2. */
const onDay = (column: string) => `${column} >= ($3::date::timestamp AT TIME ZONE $2) AND ${column} < (($3::date + 1)::timestamp AT TIME ZONE $2)`;

/** Minutes online: from each "online" until the next break, offline or logout (or now). */
function onlineMinutes(before: string | undefined, moments: { kind: string; at: number }[], start: number, end: number): number {
  let since = before === 'online' ? start : null;
  let total = 0;
  for (const { kind, at } of moments) {
    if (kind === 'online') since ??= at;
    else if (kind !== 'login' && since !== null) {
      total += at - since;
      since = null;
    }
  }
  if (since !== null) total += Math.max(0, end - since);
  return Math.round(total / 60_000);
}

export async function riderDay(db: Queryable, riderId: number, chosenDay?: string): Promise<RiderDay> {
  const { timezone } = await getSettings(db);
  const day = chosenDay ?? (await today(db, timezone));
  const params = [riderId, timezone, day];

  const log = await db.query<{ kind: RiderActivityKind; device: string; created_at: Date }>(
    `SELECT kind, device, created_at FROM rider_activity WHERE rider_id = $1 AND ${onDay('created_at')} ORDER BY id`,
    params,
  );
  const [before] = await db.query<{ kind: string }>(
    `SELECT kind FROM rider_activity WHERE rider_id = $1 AND kind <> 'login' AND created_at < ($3::date::timestamp AT TIME ZONE $2) ORDER BY id DESC LIMIT 1`,
    params,
  );
  const [bounds] = await db.query<{ start: Date; stop: Date }>(
    `SELECT ($2::date::timestamp AT TIME ZONE $1) AS start, LEAST(now(), (($2::date + 1)::timestamp AT TIME ZONE $1)) AS stop`,
    [timezone, day],
  );

  // Every step of the orders while this rider had them. 'removed': an admin gave the order to someone else.
  const steps = await db.query<{ kind: RiderMoment['kind']; at: Date; order_id: number; order_no: string; restaurant: string }>(
    `SELECT CASE WHEN e.rider_id IS DISTINCT FROM $1 THEN 'removed'
         WHEN e.kind IN ('rider_assigned', 'rider_reassigned') THEN 'assigned'
         WHEN e.kind = 'status' THEN e.status ELSE e.kind END AS kind,
       e.created_at AS at, e.order_id, o.order_no, r.name AS restaurant
     FROM order_events e JOIN orders o ON o.id = e.order_id JOIN restaurants r ON r.id = o.restaurant_id
     WHERE (e.rider_id = $1 OR e.previous_rider_id = $1) AND ${onDay('e.created_at')}
       AND (e.kind IN ('rider_assigned', 'rider_reassigned', 'rider_removed', 'reached_restaurant', 'reached_customer')
         OR (e.kind = 'status' AND e.status IN ('picked_up', 'delivered', 'cancelled')))
     ORDER BY e.id`,
    params,
  );
  const handovers = await db.query<{ amount: number; requested_at: Date }>(
    `SELECT amount, requested_at FROM cash_handovers WHERE rider_id = $1 AND ${onDay('requested_at')}`,
    params,
  );
  const [done] = await db.query<{ deliveries: number }>(
    `SELECT COUNT(*)::int AS deliveries FROM orders WHERE rider_id = $1 AND status = 'delivered' AND ${onDay('delivered_at')}`,
    params,
  );

  const moments: RiderMoment[] = [
    ...log.map((row) => ({ at: iso(row.created_at)!, kind: row.kind, ...(row.device ? { device: row.device } : {}) })),
    ...steps.map((row) => ({ at: iso(row.at)!, kind: row.kind, orderId: row.order_id, orderNo: row.order_no, restaurantName: row.restaurant })),
    ...handovers.map((row) => ({ at: iso(row.requested_at)!, kind: 'handover' as const, amount: row.amount })),
  ];
  moments.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)); // newest first
  return {
    day,
    moments,
    deliveries: done!.deliveries,
    onlineMinutes: onlineMinutes(
      before?.kind,
      log.map((row) => ({ kind: row.kind, at: row.created_at.getTime() })),
      bounds!.start.getTime(),
      bounds!.stop.getTime(),
    ),
    cashInHand: await cashInHand(db, riderId),
  };
}

export async function riderDetail(db: Queryable, riderId: number, day?: string): Promise<RiderDetail> {
  const rider = await liveRider(db, riderId);
  const theDay = await riderDay(db, riderId, day);
  const { timezone } = await getSettings(db);
  const trail = await db.query<{ lat: number; lng: number; created_at: Date }>(
    `SELECT lat, lng, created_at FROM (SELECT lat, lng, created_at FROM rider_trail WHERE rider_id = $1 AND ${onDay('created_at')}
       ORDER BY created_at DESC LIMIT 1500) t ORDER BY created_at`,
    [riderId, timezone, theDay.day],
  );
  return { rider, day: theDay, trail: trail.map((p) => ({ lat: p.lat, lng: p.lng, at: iso(p.created_at)! })) };
}
