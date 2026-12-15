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
    for (const account of DEMO_ACCOUNTS) await client(app, '10.9.0.3').login(account.email, account.password);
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
});
