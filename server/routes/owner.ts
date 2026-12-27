// Owner-only: sales figures, payouts, staff accounts and business settings.
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { User } from '../../shared/types.ts';
import type { AppContext } from '../context.ts';
import { conflict, notFound } from '../lib/errors.ts';
import {
  idParam,
  rangeQuery,
  readJson,
  readQuery,
  zAmount,
  zEmail,
  zId,
  zLat,
  zLng,
  zName,
  zOptionalText,
  zPassword,
  zPhone,
} from '../lib/validate.ts';
import { assertMayChangeAccount, assertMayCreateAccounts, currentUser, requireRole } from '../middleware/auth.ts';
import { addLedgerEntry, listLedger, payoutsSummary, resolveRange, salesCsv, salesReport } from '../services/reports.ts';
import { adminAccess, removeAdminDevice } from '../services/officeLogin.ts';
import { waitingCodes } from '../services/otp.ts';
import { getSettings, officeOf, saveSettings, settingsSchema } from '../services/settings.ts';
import { createUser, findUserById, setPassword, toUser, type UserRow } from '../services/users.ts';

export const ownerRoutes = new Hono<AppContext>();
ownerRoutes.use('*', requireRole('owner'));

ownerRoutes.get('/sales', async (c) => {
  const period = readQuery(c, rangeQuery);
  const settings = await getSettings(c.var.db);
  const range = await resolveRange(c.var.db, settings.timezone, period);
  return c.json({ report: await salesReport(c.var.db, settings, range) });
});

ownerRoutes.get('/sales.csv', async (c) => {
  const period = readQuery(c, rangeQuery);
  const settings = await getSettings(c.var.db);
  const range = await resolveRange(c.var.db, settings.timezone, period);
  const csv = await salesCsv(c.var.db, settings, range);
  return c.body(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="orders-${range.from}-to-${range.to}.csv"`,
  });
});

ownerRoutes.get('/payouts', async (c) => c.json({ summary: await payoutsSummary(c.var.db), entries: await listLedger(c.var.db) }));

ownerRoutes.post('/ledger', async (c) => {
  const input = await readJson(
    c,
    z.object({
      type: z.enum(['restaurant_payout', 'rider_payout', 'cash_deposit']),
      partyId: zId,
      amount: zAmount.min(1, 'Enter an amount'),
      note: zOptionalText('Note', 200),
    }),
  );
  await addLedgerEntry(c.var.db, { ...input, createdBy: currentUser(c).id });
  return c.json({ ok: true }, 201);
});

// ---------- Staff (admins and owners) ----------

ownerRoutes.get('/staff', async (c) => {
  const rows = await c.var.db.query<UserRow>("SELECT * FROM users WHERE role IN ('admin', 'owner') ORDER BY role DESC, name");
  const staff: User[] = rows.map(toUser);
  return c.json({ staff });
});

ownerRoutes.post('/staff', async (c) => {
  assertMayCreateAccounts(c);
  const input = await readJson(c, z.object({ role: z.enum(['admin', 'owner']), name: zName, email: zEmail, phone: zPhone, password: zPassword }));
  const user = await createUser(c.var.db, input);
  return c.json({ id: user.id }, 201);
});

async function staffMember(c: Context<AppContext>) {
  const user = await findUserById(c.var.db, idParam(c));
  if (!user || (user.role !== 'admin' && user.role !== 'owner')) throw notFound('Staff member');
  assertMayChangeAccount(c, user);
  return user;
}

ownerRoutes.patch('/staff/:id/status', async (c) => {
  const user = await staffMember(c);
  const { status } = await readJson(c, z.object({ status: z.enum(['active', 'disabled']) }));
  if (user.id === currentUser(c).id) throw conflict('You cannot disable your own account.');
  await c.var.db.transaction(async (tx) => {
    await tx.query('UPDATE users SET status = $2 WHERE id = $1', [user.id, status]);
    const [owners] = await tx.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM users WHERE role = 'owner' AND status = 'active'");
    if (!owners!.count) throw conflict('There must be at least one active owner.');
  });
  return c.json({ ok: true });
});

ownerRoutes.post('/staff/:id/password', async (c) => {
  const user = await staffMember(c);
  if (user.id === currentUser(c).id) throw conflict('Change your own password from the Account page.');
  const { password } = await readJson(c, z.object({ password: zPassword }));
  await setPassword(c.var.db, user.id, password);
  return c.json({ ok: true });
});

// ---------- Settings ----------

ownerRoutes.get('/settings', async (c) => c.json({ settings: await getSettings(c.var.db) }));

ownerRoutes.put('/settings', async (c) => {
  const input = await readJson(c, settingsSchema);
  const settings = await saveSettings(c.var.db, { ...input, ...officeOf(await getSettings(c.var.db)) });
  return c.json({ settings });
});

// ---------- Where admins may log in ----------

const adminAccessResponse = async (c: Context<AppContext>) =>
  c.json({ office: officeOf(await getSettings(c.var.db)), ...(await adminAccess(c.var.db)) });

ownerRoutes.get('/admin-access', adminAccessResponse);

ownerRoutes.put('/admin-access', async (c) => {
  const office = await readJson(
    c,
    z
      .object({
        officeLock: z.boolean(),
        officeLat: zLat,
        officeLng: zLng,
        officeRadiusMetres: z.number().int().min(50, 'Use at least 50 metres').max(2000),
      })
      .refine((v) => !v.officeLock || (v.officeLat !== null && v.officeLng !== null), {
        message: 'Put the office on the map first',
        path: ['officeLat'],
      }),
  );
  const before = await getSettings(c.var.db);
  await saveSettings(c.var.db, { ...before, ...office });
  // Switching it on ends every admin's login, so the rule counts for everyone from now.
  if (office.officeLock && !before.officeLock) await c.var.db.query("UPDATE users SET token_version = token_version + 1 WHERE role = 'admin'");
  return adminAccessResponse(c);
});

ownerRoutes.delete('/admin-access/devices/:id', async (c) => {
  await removeAdminDevice(c.var.db, idParam(c));
  return adminAccessResponse(c);
});

// ---------- Clearing test data before launch ----------

async function testDataCounts(c: Context<AppContext>) {
  const [counts] = await c.var.db.query<Record<string, number>>(
    `SELECT (SELECT COUNT(*) FROM orders)::int AS orders,
       (SELECT COUNT(*) FROM restaurants)::int AS restaurants,
       (SELECT COUNT(*) FROM users WHERE role = 'customer')::int AS customers,
       (SELECT COUNT(*) FROM users WHERE role = 'rider')::int AS riders,
       (SELECT COUNT(*) FROM users WHERE role = 'restaurant')::int AS partners,
       (SELECT COUNT(*) FROM coupons)::int AS coupons`,
  );
  return counts!;
}

/** How much "Clear test data" would delete. */
ownerRoutes.get('/test-data', async (c) => c.json({ counts: await testDataCounts(c) }));

/**
 * Deletes every order, restaurant, coupon, payout record and customer, rider and
 * restaurant account, for a clean start after testing. Owners, admins and Settings stay.
 */
/** OTPs waiting to be typed, while no SMS service is set up. */
ownerRoutes.get('/login-codes', async (c) => c.json({ smsReady: Boolean(c.var.env.sms), codes: c.var.env.sms ? [] : await waitingCodes(c.var.db) }));

ownerRoutes.post('/test-data/clear', async (c) => {
  assertMayCreateAccounts(c);
  const { confirm } = await readJson(c, z.object({ confirm: z.string() }));
  if (confirm.trim().toUpperCase() !== 'DELETE') throw conflict('Type DELETE to confirm.', 'not_confirmed');
  const counts = await testDataCounts(c);
  await c.var.db.transaction(async (tx) => {
    await tx.exec(`
      DELETE FROM orders;
      DELETE FROM order_counters;
      DELETE FROM ledger_entries;
      DELETE FROM coupons;
      DELETE FROM restaurants;
      DELETE FROM users WHERE role IN ('customer', 'rider', 'restaurant');
      DELETE FROM images;
      DELETE FROM otp_codes;
      DELETE FROM meal_notifications;
      DELETE FROM rate_limits;
    `);
  });
  return c.json({ deleted: counts });
});
