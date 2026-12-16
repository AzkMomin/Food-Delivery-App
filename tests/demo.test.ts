// Demo mode on a live trial site (DEMO_MODE=true): demo accounts sit next to
// the real owner, and stop working as soon as demo mode is switched off.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../server/app.ts';
import type { Db } from '../server/db/types.ts';
import type { AppEnv } from '../server/env.ts';
import { isDemoEmail } from '../server/lib/demo.ts';
import { DEMO_ACCOUNTS, seedDemoData } from '../server/seed/demo.ts';
import { client, createMigratedDatabase, fails, ok } from './helpers.ts';

const liveEnv: AppEnv = {
  jwtSecret: 'test-secret-that-is-long-enough',
  isProduction: true,
  bootstrapOwner: { email: 'real.owner@shop.com', password: 'real-owner-pass', name: 'Real Owner' },
  demoAccounts: DEMO_ACCOUNTS,
};

let db: Db;
before(async () => {
  db = await createMigratedDatabase();
  // The owner already saved settings before demo mode was switched on.
  await db.query(`INSERT INTO settings (id, data) VALUES (1, '{"appName":"Real Shop"}'::jsonb)`);
});
after(() => db.close());

describe('demo mode on a live site', () => {
  test('adds demo accounts beside the real owner, once, keeping saved settings', async () => {
    assert.equal(await seedDemoData(db, { besideRealData: true }), true);
    assert.equal(await seedDemoData(db, { besideRealData: true }), false);

    const app = createApp({ db, env: liveEnv });
    const visitor = client(app, '10.9.0.1');
    const config = ok(await visitor.get('/config'));
    assert.equal(config.demoOnLiveSite, true);
    assert.equal(config.settings.appName, 'Real Shop');

    // The demo owner does not stop the real owner from being created.
    await client(app, '10.9.0.2').login('real.owner@shop.com', 'real-owner-pass');
    for (const account of DEMO_ACCOUNTS) {
      const person = client(app, '10.9.0.3');
      await (account.role === 'rider' ? person.asApp('rider') : person).login(account.email, account.password);
    }
  });

  test('every account the demo data creates is known as a demo account', async () => {
    const rows = await db.query<{ email: string }>("SELECT email FROM users WHERE email LIKE '%@demo.com'");
    assert.ok(rows.length >= 10);
    for (const row of rows) assert.ok(isDemoEmail(row.email), `${row.email} is missing from server/lib/demo.ts`);
  });

  test('switching demo mode off locks the demo accounts and their sessions', async () => {
    const demoApp = createApp({ db, env: liveEnv });
    const signedIn = await client(demoApp, '10.9.0.4').post('/auth/login', { email: 'owner@demo.com', password: 'demo1234' });
    const cookie = signedIn.headers.get('set-cookie')!.split(';')[0]!;

    const app = createApp({ db, env: { ...liveEnv, demoAccounts: null } });
    const visitor = client(app, '10.9.0.5');
    assert.equal(ok(await visitor.get('/config')).demoOnLiveSite, false);
    fails(await visitor.post('/auth/login', { email: 'owner@demo.com', password: 'demo1234' }), 401, 'invalid_login');
    const me = ok(await client(app, '10.9.0.6').send('GET', '/auth/me', undefined, { cookie }));
    assert.equal(me.user, null);
    fails(await client(app, '10.9.0.7').send('GET', '/owner/sales', undefined, { cookie }), 401);
    await client(app, '10.9.0.8').login('real.owner@shop.com', 'real-owner-pass');
  });

  test('demo staff cannot change or create real accounts', async () => {
    const app = createApp({ db, env: liveEnv });
    const realOwner = (await db.query<{ id: number }>("SELECT id FROM users WHERE email = 'real.owner@shop.com'"))[0]!.id;
    const demoAdmin = (await db.query<{ id: number }>("SELECT id FROM users WHERE email = 'admin@demo.com'"))[0]!.id;
    const realCustomer = ok(await client(app, '10.9.1.1').post('/auth/register', { name: 'Real Person', email: 'real@person.com', phone: '9876500000', password: 'real-pass-123' }), 201).user.id;

    const demoOwner = client(app, '10.9.1.2');
    await demoOwner.login('owner@demo.com');
    fails(await demoOwner.post(`/owner/staff/${realOwner}/password`, { password: 'taken-over-1' }), 403, 'forbidden');
    fails(await demoOwner.patch(`/owner/staff/${realOwner}/status`, { status: 'disabled' }), 403, 'forbidden');
    fails(await demoOwner.post('/owner/staff', { role: 'owner', name: 'Sneaky', email: 'sneaky@x.com', phone: '9876500001', password: 'sneaky-pass' }), 403, 'forbidden');
    fails(await demoOwner.post(`/admin/users/${realCustomer}/password`, { password: 'taken-over-1' }), 403, 'forbidden');
    fails(await demoOwner.patch(`/admin/users/${realCustomer}/status`, { status: 'disabled' }), 403, 'forbidden');
    fails(await demoOwner.post('/admin/users', { role: 'customer', name: 'Sneaky', email: 'sneaky2@x.com', phone: '9876500002', password: 'sneaky-pass' }), 403, 'forbidden');
    // Demo accounts can still manage each other, so every demo screen works.
    ok(await demoOwner.post(`/owner/staff/${demoAdmin}/password`, { password: 'demo1234' }));

    await client(app, '10.9.1.3').login('real.owner@shop.com', 'real-owner-pass');
    await client(app, '10.9.1.4').login('real@person.com', 'real-pass-123');
  });
});

