// Money reports. Only owners (whole business) and restaurant partners
// (their own restaurant) can reach these.

import type {
  LedgerEntry,
  LedgerType,
  PartnerSalesReport,
  PayoutsSummary,
  RiderEarnings,
  SalesReport,
  SalesTotals,
  Settings,
} from '../../shared/types.ts';
import type { Db, Queryable } from '../db/types.ts';
import { badRequest, notFound } from '../lib/errors.ts';
import { pendingHandover } from './handovers.ts';
import { iso } from './util.ts';

export interface DateRange {
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export async function today(db: Queryable, timezone: string): Promise<string> {
  const [row] = await db.query<{ today: string }>("SELECT to_char(now() AT TIME ZONE $1, 'YYYY-MM-DD') AS today", [timezone]);
  return row!.today;
}

/**
 * A report period in the business time zone: explicit dates, or the last `days`
 * days ending today (30 unless stated).
 */
export async function resolveRange(db: Queryable, timezone: string, input: { from?: string; to?: string; days?: number } = {}): Promise<DateRange> {
  const end = input.to ?? (await today(db, timezone));
  const start = input.from ?? addDays(end, 1 - (input.days ?? 30));
  if (Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) throw badRequest('Invalid date.');
  if (start > end) throw badRequest('The start date must be before the end date.');
  if ((Date.parse(end) - Date.parse(start)) / DAY_MS > 366) throw badRequest('Choose a range of one year or less.');
  return { from: start, to: end };
}

function eachDay({ from, to }: DateRange): string[] {
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** SQL condition: `column` falls inside the range. Uses $1 = time zone, $2 = from, $3 = to. */
const inRange = (column: string) =>
  `${column} >= ($2::date::timestamp AT TIME ZONE $1) AND ${column} < (($3::date + 1)::timestamp AT TIME ZONE $1)`;

const rangeParams = (timezone: string, range: DateRange) => [timezone, range.from, range.to];

export async function salesReport(db: Queryable, settings: Settings, range: DateRange): Promise<SalesReport> {
  const params = rangeParams(settings.timezone, range);

  const [money] = await db.query<Omit<SalesTotals, 'orders' | 'cancelled' | 'netRevenue' | 'averageOrderValue'>>(
    `SELECT COUNT(*)::int AS delivered,
       COALESCE(SUM(total), 0)::float8 AS "grossValue",
       COALESCE(SUM(subtotal), 0)::float8 AS "itemSales",
       COALESCE(SUM(discount), 0)::float8 AS discounts,
       COALESCE(SUM(delivery_fee), 0)::float8 AS "deliveryFees",
       COALESCE(SUM(platform_fee), 0)::float8 AS "platformFees",
       COALESCE(SUM(tax), 0)::float8 AS tax,
       COALESCE(SUM(commission_amount), 0)::float8 AS commission,
       COALESCE(SUM(rider_payout), 0)::float8 AS "riderPayouts"
     FROM orders WHERE status = 'delivered' AND ${inRange('delivered_at')}`,
    params,
  );
  const [placed] = await db.query<{ orders: number; cancelled: number }>(
    `SELECT COUNT(*)::int AS orders, COUNT(*) FILTER (WHERE status IN ('cancelled', 'rejected'))::int AS cancelled
     FROM orders WHERE ${inRange('placed_at')}`,
    params,
  );

  const m = money!;
  const netRevenue = m.commission + m.deliveryFees + m.platformFees - m.discounts - m.riderPayouts;
  const totals: SalesTotals = {
    ...m,
    orders: placed!.orders,
    cancelled: placed!.cancelled,
    netRevenue,
    averageOrderValue: m.delivered ? Math.round(m.grossValue / m.delivered) : 0,
  };

  const daily = await db.query<{ date: string; orders: number; gross: number; net: number }>(
    `SELECT to_char(delivered_at AT TIME ZONE $1, 'YYYY-MM-DD') AS date, COUNT(*)::int AS orders,
       SUM(total)::float8 AS gross,
       SUM(commission_amount + delivery_fee + platform_fee - discount - rider_payout)::float8 AS net
     FROM orders WHERE status = 'delivered' AND ${inRange('delivered_at')}
     GROUP BY 1`,
    params,
  );
  const byDate = new Map(daily.map((d) => [d.date, d]));

  const byRestaurant = await db.query<SalesReport['byRestaurant'][number]>(
    `SELECT r.id AS "restaurantId", r.name, COUNT(*)::int AS orders, SUM(o.subtotal)::float8 AS "itemSales",
       SUM(o.commission_amount)::float8 AS commission, SUM(o.subtotal - o.commission_amount)::float8 AS "partnerEarnings"
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.status = 'delivered' AND ${inRange('o.delivered_at')}
     GROUP BY r.id, r.name ORDER BY "itemSales" DESC LIMIT 50`,
    params,
  );
  const topItems = await db.query<SalesReport['topItems'][number]>(
    `SELECT i.name, r.name AS "restaurantName", SUM(i.quantity)::int AS quantity, SUM(i.line_total)::float8 AS sales
     FROM order_items i JOIN orders o ON o.id = i.order_id JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.status = 'delivered' AND ${inRange('o.delivered_at')}
     GROUP BY i.name, r.name ORDER BY quantity DESC, sales DESC LIMIT 10`,
    params,
  );

  return {
    ...range,
    totals,
    daily: eachDay(range).map((date) => {
      const row = byDate.get(date);
      return { date, orders: row?.orders ?? 0, grossValue: row?.gross ?? 0, netRevenue: row?.net ?? 0 };
    }),
    byRestaurant,
    topItems,
  };
}

export async function partnerSalesReport(db: Queryable, restaurantId: number, settings: Settings, range: DateRange): Promise<PartnerSalesReport> {
  const params = [...rangeParams(settings.timezone, range), restaurantId];
  const condition = `status = 'delivered' AND restaurant_id = $4 AND ${inRange('delivered_at')}`;

  const [totals] = await db.query<{ orders: number; itemSales: number; commission: number }>(
    `SELECT COUNT(*)::int AS orders, COALESCE(SUM(subtotal), 0)::float8 AS "itemSales",
       COALESCE(SUM(commission_amount), 0)::float8 AS commission
     FROM orders WHERE ${condition}`,
    params,
  );
  const daily = await db.query<{ date: string; orders: number; sales: number; net: number }>(
    `SELECT to_char(delivered_at AT TIME ZONE $1, 'YYYY-MM-DD') AS date, COUNT(*)::int AS orders,
       SUM(subtotal)::float8 AS sales, SUM(subtotal - commission_amount)::float8 AS net
     FROM orders WHERE ${condition} GROUP BY 1`,
    params,
  );
  const byDate = new Map(daily.map((d) => [d.date, d]));
  const topItems = await db.query<PartnerSalesReport['topItems'][number]>(
    `SELECT i.name, SUM(i.quantity)::int AS quantity, SUM(i.line_total)::float8 AS sales
     FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.status = 'delivered' AND o.restaurant_id = $4 AND ${inRange('o.delivered_at')}
     GROUP BY i.name ORDER BY quantity DESC, sales DESC LIMIT 10`,
    params,
  );
  const [balance] = await db.query<{ earned: number; paid: number }>(
    `SELECT
       (SELECT COALESCE(SUM(subtotal - commission_amount), 0) FROM orders WHERE restaurant_id = $1 AND status = 'delivered')::float8 AS earned,
       (SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE restaurant_id = $1 AND type = 'restaurant_payout')::float8 AS paid`,
    [restaurantId],
  );

  const t = totals!;
  const netEarnings = t.itemSales - t.commission;
  return {
    ...range,
    totals: {
      orders: t.orders,
      itemSales: t.itemSales,
      commission: t.commission,
      netEarnings,
      averageOrderValue: t.orders ? Math.round(t.itemSales / t.orders) : 0,
    },
    daily: eachDay(range).map((date) => {
      const row = byDate.get(date);
      return { date, orders: row?.orders ?? 0, itemSales: row?.sales ?? 0, netEarnings: row?.net ?? 0 };
    }),
    topItems,
    balance: { earned: balance!.earned, paid: balance!.paid, outstanding: balance!.earned - balance!.paid },
  };
}

export async function riderEarnings(db: Queryable, riderId: number, settings: Settings): Promise<RiderEarnings> {
  const day = await today(db, settings.timezone);
  const period = async (from: string) => {
    const [row] = await db.query<{ deliveries: number; earnings: number }>(
      `SELECT COUNT(*)::int AS deliveries, COALESCE(SUM(rider_payout), 0)::float8 AS earnings
       FROM orders WHERE rider_id = $4 AND status = 'delivered' AND ${inRange('delivered_at')}`,
      [settings.timezone, from, day, riderId],
    );
    return row!;
  };
  const [allTime] = await db.query<{ deliveries: number; earnings: number; cod: number; paid: number; deposited: number }>(
    `SELECT COUNT(*)::int AS deliveries, COALESCE(SUM(rider_payout), 0)::float8 AS earnings,
       COALESCE(SUM(total) FILTER (WHERE payment_method = 'cod'), 0)::float8 AS cod,
       (SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE rider_id = $1 AND type = 'rider_payout')::float8 AS paid,
       (SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE rider_id = $1 AND type = 'cash_deposit')::float8 AS deposited
     FROM orders WHERE rider_id = $1 AND status = 'delivered'`,
    [riderId],
  );
  const a = allTime!;
  return {
    today: await period(day),
    week: await period(addDays(day, -6)),
    month: await period(addDays(day, -29)),
    allTime: { deliveries: a.deliveries, earnings: a.earnings },
    paidOut: a.paid,
    unpaid: a.earnings - a.paid,
    cashInHand: a.cod - a.deposited,
    pendingHandover: await pendingHandover(db, riderId),
  };
}

export async function payoutsSummary(db: Queryable): Promise<PayoutsSummary> {
  const restaurants = await db.query<{ restaurantId: number; name: string; earned: number; paid: number }>(
    `SELECT r.id AS "restaurantId", r.name,
       COALESCE((SELECT SUM(subtotal - commission_amount) FROM orders WHERE restaurant_id = r.id AND status = 'delivered'), 0)::float8 AS earned,
       COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE restaurant_id = r.id AND type = 'restaurant_payout'), 0)::float8 AS paid
     FROM restaurants r ORDER BY r.name`,
  );
  const riders = await db.query<{ riderId: number; name: string; earned: number; paid: number; collected: number; deposited: number }>(
    `SELECT u.id AS "riderId", u.name,
       COALESCE((SELECT SUM(rider_payout) FROM orders WHERE rider_id = u.id AND status = 'delivered'), 0)::float8 AS earned,
       COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE rider_id = u.id AND type = 'rider_payout'), 0)::float8 AS paid,
       COALESCE((SELECT SUM(total) FROM orders WHERE rider_id = u.id AND status = 'delivered' AND payment_method = 'cod'), 0)::float8 AS collected,
       COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE rider_id = u.id AND type = 'cash_deposit'), 0)::float8 AS deposited
     FROM users u WHERE u.role = 'rider' ORDER BY u.name`,
  );
  return {
    restaurants: restaurants.map((r) => ({ ...r, outstanding: r.earned - r.paid })),
    riders: riders.map(({ collected, deposited, ...r }) => ({ ...r, outstanding: r.earned - r.paid, cashInHand: collected - deposited })),
  };
}

export async function addLedgerEntry(
  db: Db,
  input: { type: LedgerType; partyId: number; amount: number; note: string; createdBy: number },
): Promise<void> {
  await db.transaction(async (tx) => {
    const forRestaurant = input.type === 'restaurant_payout';
    // Lock the party so two payments recorded at once cannot overpay.
    const [party] = forRestaurant
      ? await tx.query('SELECT id FROM restaurants WHERE id = $1 FOR UPDATE', [input.partyId])
      : await tx.query("SELECT id FROM users WHERE id = $1 AND role = 'rider' FOR UPDATE", [input.partyId]);
    if (!party) throw notFound(forRestaurant ? 'Restaurant' : 'Rider');

    const summary = await payoutsSummary(tx);
    const limit = forRestaurant
      ? summary.restaurants.find((r) => r.restaurantId === input.partyId)!.outstanding
      : input.type === 'rider_payout'
        ? summary.riders.find((r) => r.riderId === input.partyId)!.outstanding
        : summary.riders.find((r) => r.riderId === input.partyId)!.cashInHand;
    if (input.amount > limit) throw badRequest(`The amount is more than the balance of ₹${(limit / 100).toFixed(2)}.`);

    await tx.query(
      'INSERT INTO ledger_entries (type, restaurant_id, rider_id, amount, note, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
      [input.type, forRestaurant ? input.partyId : null, forRestaurant ? null : input.partyId, input.amount, input.note, input.createdBy],
    );
  });
}

export async function listLedger(db: Queryable): Promise<LedgerEntry[]> {
  const rows = await db.query<{ id: number; type: LedgerType; party: string; amount: number; note: string; by: string; created_at: Date }>(
    `SELECT l.id, l.type, COALESCE(r.name, u.name, '') AS party, l.amount, l.note, COALESCE(c.name, '') AS by, l.created_at
     FROM ledger_entries l
     LEFT JOIN restaurants r ON r.id = l.restaurant_id
     LEFT JOIN users u ON u.id = l.rider_id
     LEFT JOIN users c ON c.id = l.created_by
     ORDER BY l.id DESC LIMIT 100`,
  );
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    partyName: row.party,
    amount: row.amount,
    note: row.note,
    createdByName: row.by,
    createdAt: iso(row.created_at)!,
  }));
}

/** Makes a value safe for CSV, including against spreadsheet formula injection. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function salesCsv(db: Queryable, settings: Settings, range: DateRange): Promise<string> {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT o.order_no, to_char(o.placed_at AT TIME ZONE $1, 'YYYY-MM-DD HH24:MI') AS placed, r.name AS restaurant,
       c.name AS customer, COALESCE(rd.name, '') AS rider, o.status, o.payment_method, o.payment_status,
       o.subtotal, o.discount, o.points_used, o.delivery_fee, o.platform_fee, o.tax, o.total, o.commission_amount, o.rider_payout
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     JOIN users c ON c.id = o.customer_id
     LEFT JOIN users rd ON rd.id = o.rider_id
     WHERE ${inRange('o.placed_at')}
     ORDER BY o.id`,
    rangeParams(settings.timezone, range),
  );
  const money = ['subtotal', 'discount', 'delivery_fee', 'platform_fee', 'tax', 'total', 'commission_amount', 'rider_payout'];
  const columns = ['order_no', 'placed', 'restaurant', 'customer', 'rider', 'status', 'payment_method', 'payment_status', ...money, 'points_used'];
  const lines = rows.map((row) =>
    columns.map((column) => csvCell(money.includes(column) ? (Number(row[column]) / 100).toFixed(2) : row[column])).join(','),
  );
  return [columns.join(','), ...lines].join('\r\n');
}
