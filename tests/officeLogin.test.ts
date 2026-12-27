// The office lock for admins: off by default; then a device and a place need an owner's one-time key.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { client, fails, ok, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

let ips = 0;
const newClient = () => client(app, `10.10.0.${++ips}`);
const OFFICE = { lat: 19.2967, lng: 73.0631 };
const HOME = { lat: 19.281, lng: 73.05 };
const LAPTOP = 'a'.repeat(48);
const PHONE = 'b'.repeat(48);
const admin = (extra: object = {}, password = 'demo1234') =>
  newClient().post('/auth/login', { email: 'admin@demo.com', password, role: 'admin', ...extra });

test('the office lock', async () => {
  const owner = await newClient().login('owner@demo.com');
  const access = async () => ok(await owner.get('/owner/admin-access'));
  const keyFor = async () => (await access()).requests[0].key as string;
  const lock = (extra: object = {}) =>
    owner.put('/owner/admin-access', { officeLock: true, officeLat: OFFICE.lat, officeLng: OFFICE.lng, officeRadiusMetres: 150, ...extra });

  // Off by default: nothing changes for admins, anywhere.
  assert.equal((await access()).office.officeLock, false);
  const already = await newClient().login('admin@demo.com');
  fails(await already.get('/owner/admin-access'), 403);
  fails(await lock({ officeLat: null, officeLng: null }), 400);

  ok(await lock());
  fails(await already.get('/admin/overview'), 401); // logins from before end
  fails(await admin(), 403, 'location_needed');
  fails(await admin({ deviceId: LAPTOP }), 403, 'location_needed');

  // A wrong password says nothing about the lock and makes no key.
  fails(await admin({ deviceId: LAPTOP, ...OFFICE }, 'wrong-pass'), 401, 'invalid_login');
  assert.equal((await access()).requests.length, 0);

  // First time on this device, even at the office: a key.
  fails(await admin({ deviceId: LAPTOP, ...OFFICE }), 403, 'key_needed');
  const key = await keyFor();
  assert.match(key, /^([A-HJKMNP-Z2-9]{5}-){3}[A-HJKMNP-Z2-9]{5}$/);
  fails(await admin({ deviceId: LAPTOP, ...OFFICE }), 403, 'key_needed');
  assert.equal(await keyFor(), key, 'asking again keeps the same key');
  fails(await admin({ deviceId: LAPTOP, ...OFFICE, key: 'A'.repeat(20) }), 403, 'key_wrong');
  fails(await admin({ deviceId: PHONE, ...OFFICE, key }), 403, 'key_expired'); // the key is for the laptop only
  ok(await admin({ deviceId: LAPTOP, ...OFFICE, key: key.toLowerCase() }));
  assert.equal((await access()).requests.length, 0);

  // Next time: no key. A few metres away is still the office.
  ok(await admin({ deviceId: LAPTOP, ...OFFICE }));
  ok(await admin({ deviceId: LAPTOP, lat: OFFICE.lat + 0.0008, lng: OFFICE.lng }));

  // The same laptop at home: a new key, once; then home and office both work.
  fails(await admin({ deviceId: LAPTOP, ...HOME }), 403, 'key_needed');
  fails(await admin({ deviceId: LAPTOP, ...HOME, key }), 403, 'key_wrong'); // the old key is used up
  ok(await admin({ deviceId: LAPTOP, ...HOME, key: await keyFor() }));
  ok(await admin({ deviceId: LAPTOP, ...HOME }));
  ok(await admin({ deviceId: LAPTOP, ...OFFICE }));

  // A new device at the office needs its own key. Five wrong tries end it, also with the right key after.
  fails(await admin({ deviceId: PHONE, ...OFFICE }), 403, 'key_needed');
  const phoneKey = await keyFor();
  for (let i = 0; i < 5; i++) fails(await admin({ deviceId: PHONE, ...OFFICE, key: 'B'.repeat(20) }), 403, 'key_wrong');
  await db.query('DELETE FROM rate_limits');
  fails(await admin({ deviceId: PHONE, ...OFFICE, key: phoneKey }), 403, 'key_expired');
  // Old keys stop working.
  fails(await admin({ deviceId: PHONE, ...OFFICE }), 403, 'key_needed');
  await db.query("UPDATE admin_login_requests SET expires_at = now() - interval '1 second'");
  fails(await admin({ deviceId: PHONE, ...OFFICE, key: phoneKey }), 403, 'key_expired');

  // Removing a device logs the admin out, and that device needs a key again.
  const working = newClient();
  ok(await working.post('/auth/login', { email: 'admin@demo.com', password: 'demo1234', role: 'admin', deviceId: LAPTOP, ...HOME }));
  for (const d of (await access()).devices) ok(await owner.del(`/owner/admin-access/devices/${d.id}`));
  fails(await working.get('/admin/overview'), 401);
  fails(await admin({ deviceId: LAPTOP, ...OFFICE }), 403, 'key_needed');

  // Owners, riders and restaurants are not affected, and the Settings page cannot switch it off by accident.
  await newClient().login('owner@demo.com');
  await newClient().login('partner@demo.com');
  const { settings } = ok(await owner.get('/owner/settings'));
  ok(await owner.put('/owner/settings', { ...settings, officeLock: false }));
  assert.equal((await access()).office.officeLock, true);
  ok(await lock({ officeLock: false }));
  await newClient().login('admin@demo.com');
});
