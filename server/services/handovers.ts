// Riders hand the cash they collected to the office: the rider asks, and an admin or owner
// approves once the money is counted. Who approved it is kept. Approving also writes the
// ledger entry that lowers the rider's "cash in hand".
import type { HandoverStatus, Role } from '../../shared/constants.ts';
import type { CashHandover, HandoverList } from '../../shared/types.ts';
import type { Db, Queryable } from '../db/types.ts';
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { iso } from './util.ts';

/** Cash from delivered orders that the office has not received yet, in paise. */
export async function cashInHand(db: Queryable, riderId: number): Promise<number> {
  const [row] = await db.query<{ cash: number }>(
    `SELECT (COALESCE((SELECT SUM(total) FROM orders WHERE rider_id = $1 AND status = 'delivered' AND payment_method = 'cod'), 0)
           - COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE rider_id = $1 AND type = 'cash_deposit'), 0))::float8 AS cash`,
    [riderId],
  );
  return row!.cash;
}

interface HandoverRow {
  id: number;
  rider_id: number;
  rider: string;
  amount: number;
  note: string;
  status: HandoverStatus;
  requested_at: Date;
  decider: string | null;
  decider_role: Role | null;
  decided_at: Date | null;
  decision_note: string;
}

const SELECT = `SELECT h.*, r.name AS rider, d.name AS decider, d.role AS decider_role
  FROM cash_handovers h JOIN users r ON r.id = h.rider_id LEFT JOIN users d ON d.id = h.decided_by`;

const toHandover = (row: HandoverRow): CashHandover => ({
  id: row.id,
  riderId: row.rider_id,
  riderName: row.rider,
  amount: row.amount,
  note: row.note,
  status: row.status,
  requestedAt: iso(row.requested_at)!,
  decidedByName: row.decider,
  decidedByRole: row.decider_role,
  decidedAt: iso(row.decided_at),
  decisionNote: row.decision_note,
});

export async function riderHandovers(db: Queryable, riderId: number): Promise<CashHandover[]> {
  return (await db.query<HandoverRow>(`${SELECT} WHERE h.rider_id = $1 ORDER BY h.id DESC LIMIT 50`, [riderId])).map(toHandover);
}

export async function pendingHandover(db: Queryable, riderId: number): Promise<CashHandover | null> {
  const [row] = await db.query<HandoverRow>(`${SELECT} WHERE h.rider_id = $1 AND h.status = 'pending'`, [riderId]);
  return row ? toHandover(row) : null;
}

const rupees = (paise: number) => `₹${paise % 100 ? (paise / 100).toFixed(2) : paise / 100}`;

/** Locks the rider, so two taps (or a tap and an approval) cannot count the same cash twice. */
async function lockRider(tx: Queryable, riderId: number) {
  await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [riderId]);
}

export async function requestHandover(db: Db, riderId: number, amount: number, note: string): Promise<CashHandover> {
  return db.transaction(async (tx) => {
    await lockRider(tx, riderId);
    if (await pendingHandover(tx, riderId)) throw conflict('Your last request is still waiting for the office.', 'handover_pending');
    const cash = await cashInHand(tx, riderId);
    if (amount > cash) throw badRequest(`You have ${rupees(cash)} to hand over.`);
    await tx.query('INSERT INTO cash_handovers (rider_id, amount, note) VALUES ($1, $2, $3)', [riderId, amount, note]);
    return (await pendingHandover(tx, riderId))!;
  });
}

/** The rider typed a wrong amount and takes the request back. */
export async function cancelHandover(db: Queryable, riderId: number, id: number): Promise<void> {
  const [row] = await db.query(
    "UPDATE cash_handovers SET status = 'cancelled', decided_at = now() WHERE id = $1 AND rider_id = $2 AND status = 'pending' RETURNING id",
    [id, riderId],
  );
  if (!row) throw conflict('The office has already answered this request.', 'already_decided');
}

export async function decideHandover(db: Db, input: { id: number; approve: boolean; note: string; by: number }): Promise<CashHandover> {
  return db.transaction(async (tx) => {
    const [found] = await tx.query<{ rider_id: number }>('SELECT rider_id FROM cash_handovers WHERE id = $1', [input.id]);
    if (!found) throw notFound('Request');
    await lockRider(tx, found.rider_id);
    const [current] = await tx.query<HandoverRow>(`${SELECT} WHERE h.id = $1`, [input.id]);
    if (current!.status !== 'pending') {
      const who = current!.decider ? ` by ${current!.decider}` : ' by the rider';
      throw conflict(`This request was already ${current!.status}${who}.`, 'already_decided');
    }
    let ledgerId: number | null = null;
    if (input.approve) {
      const cash = await cashInHand(tx, found.rider_id);
      if (current!.amount > cash)
        throw conflict(`${current!.rider} now has only ${rupees(cash)} in hand. Decline this request, so they can send a new one.`);
      const [entry] = await tx.query<{ id: number }>(
        "INSERT INTO ledger_entries (type, rider_id, amount, note, created_by) VALUES ('cash_deposit', $1, $2, $3, $4) RETURNING id",
        [found.rider_id, current!.amount, `Cash handover #${input.id}`, input.by],
      );
      ledgerId = entry!.id;
    } else if (!input.note) throw badRequest('Please give a reason, so the rider knows what to do.');
    await tx.query('UPDATE cash_handovers SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4, ledger_id = $5 WHERE id = $1', [
      input.id,
      input.approve ? 'approved' : 'declined',
      input.by,
      input.note,
      ledgerId,
    ]);
    const [row] = await tx.query<HandoverRow>(`${SELECT} WHERE h.id = $1`, [input.id]);
    return toHandover(row!);
  });
}

export async function listHandovers(
  db: Queryable,
  filter: { status: HandoverStatus | 'all'; riderId: number; approverId: number; page: number },
): Promise<HandoverList> {
  const conditions = ['TRUE'];
  const params: unknown[] = [];
  const add = (value: unknown) => `$${params.push(value)}`;
  if (filter.status !== 'all') conditions.push(`h.status = ${add(filter.status)}`);
  if (filter.riderId) conditions.push(`h.rider_id = ${add(filter.riderId)}`);
  if (filter.approverId) conditions.push(`h.decided_by = ${add(filter.approverId)}`);
  const where = `WHERE ${conditions.join(' AND ')}`;
  const [sum] = await db.query<{ total: number; amount: number }>(
    `SELECT COUNT(*)::int AS total, COALESCE(SUM(amount), 0)::float8 AS amount FROM cash_handovers h ${where}`,
    params,
  );
  const [pending] = await db.query<{ count: number; amount: number }>(
    "SELECT COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::float8 AS amount FROM cash_handovers WHERE status = 'pending'",
  );
  const rows = await db.query<HandoverRow>(
    `${SELECT} ${where} ORDER BY (h.status = 'pending') DESC, h.id DESC LIMIT 25 OFFSET ${(filter.page - 1) * 25}`,
    params,
  );
  return {
    items: rows.map(toHandover),
    total: sum!.total,
    amount: sum!.amount,
    pending: pending!,
    riders: await db.query("SELECT id, name FROM users WHERE role = 'rider' AND id IN (SELECT rider_id FROM cash_handovers) ORDER BY name"),
    approvers: await db.query('SELECT id, name FROM users WHERE id IN (SELECT decided_by FROM cash_handovers) ORDER BY name'),
  };
}
