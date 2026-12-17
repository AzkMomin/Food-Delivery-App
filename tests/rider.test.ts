// Rider rules: work only with location on, breaks, and no giving orders back.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { changeSettings, client, fails, ok, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => {
  ({ db, app } = await startTestApp());
  // These tests are about the rider's own rules, so riders pick their own orders here.
  await changeSettings(app, { riderSelfAssign: true });
});
after(() => db.close());

let ip = 0;
const newClient = () => client(app, `10.5.0.${++ip}`);
const HERE = { lat: 19.2965, lng: 73.0747 };

async function newRider(email: string) {
  const admin = await newClient().login('admin@demo.com');
  ok(await admin.post('/admin/users', { role: 'rider', name: 'Test Rider', email, phone: '9822233344', password: 'password123', vehicleNumber: 'MH12AB0001' }), 201);
  return newClient().asApp('rider').login(email, 'password123');
}

/** A placed and accepted order, ready for a rider. */
async function acceptedOrder(tag: string) {
  const customer = newClient();
  ok(await customer.post('/auth/register', { name: 'Hungry', email: `${tag}@eat.com`, phone: '9811122233', password: 'password123' }), 201);
  const { address } = ok(
    await customer.post('/me/addresses', {
      label: 'Home',
      recipientName: 'Hungry',
      phone: '9811122233',
      line1: '1 Road',
      line2: '',
      city: 'Bhiwandi',
      pincode: '421302',
      lat: 19.301,
      lng: 73.0793,
    }),
    201,
  );
  const { restaurant } = ok(await newClient().get('/restaurants/spice-route-kitchen'));
  const dal = restaurant.categories.flatMap((c: any) => c.items).find((i: any) => i.name === 'Dal Makhani');
  const { quote } = ok(await customer.post('/me/quote', { restaurantId: restaurant.id, lines: [{ menuItemId: dal.id, quantity: 1 }], addressId: address.id }));
  const { order } = ok(
    await customer.post('/me/orders', { restaurantId: restaurant.id, lines: [{ menuItemId: dal.id, quantity: 1 }], addressId: address.id, paymentMethod: 'cod', clientRequestId: `rider-${tag}`, expectedTotal: quote.total }),
    201,
  );
  const partner = await newClient().login('partner@demo.com');
  ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'accepted' }));
  return order.id as number;
}

const makeLocationOld = (email: string) =>
  db.query("UPDATE rider_profiles SET location_updated_at = now() - interval '10 minutes' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

describe('riders', () => {
  test('cannot go online or work without a fresh location', async () => {
    const rider = await newRider('loc@ride.com');
    fails(await rider.patch('/rider/status', { status: 'online' }), 409, 'location_required');
    const online = ok(await rider.patch('/rider/status', { status: 'online', ...HERE })).profile;
    assert.equal(online.status, 'online');

    const id = await acceptedOrder('loc');
    await makeLocationOld('loc@ride.com');
    fails(await rider.post(`/rider/orders/${id}/claim`), 409, 'location_required');
    ok(await rider.post('/rider/location', HERE));
    ok(await rider.post(`/rider/orders/${id}/claim`));

    const partner = await newClient().login('partner@demo.com');
    ok(
      await partner.post(`/partner/orders/${id}/status`, {
        status: 'preparing',
      }),
    );
    const code = ok(await partner.get(`/partner/orders/${id}`)).order.pickupCode;
    await makeLocationOld('loc@ride.com');
    fails(await rider.post(`/rider/orders/${id}/pickup`, { code }), 409, 'location_required');
    ok(await rider.post('/rider/location', HERE));
    ok(await rider.post(`/rider/orders/${id}/pickup`, { code }));
  });

  test('cannot cancel or give back an order', async () => {
    const rider = await newRider('keep@ride.com');
    ok(await rider.patch('/rider/status', { status: 'online', ...HERE }));
    const id = await acceptedOrder('keep');
    ok(await rider.post(`/rider/orders/${id}/claim`));
    fails(await rider.post(`/rider/orders/${id}/release`), 404);
    fails(await rider.post(`/rider/orders/${id}/status`, { status: 'cancelled' }), 404);
    assert.equal(ok(await rider.get('/rider/orders/active')).orders[0].id, id);
  });

  test('a break pauses new orders and can be ended', async () => {
    const rider = await newRider('rest@ride.com');
    fails(await rider.patch('/rider/status', { status: 'break' }), 409); // offline riders have nothing to pause
    ok(await rider.patch('/rider/status', { status: 'online', ...HERE }));
    const onBreak = ok(await rider.patch('/rider/status', { status: 'break' })).profile;
    assert.equal(onBreak.status, 'break');
    assert.ok(onBreak.breakStartedAt);

    const id = await acceptedOrder('rest');
    assert.deepEqual(ok(await rider.get('/rider/orders/available')).jobs, []);
    fails(await rider.post(`/rider/orders/${id}/claim`), 409, 'on_break');

    const admin = await newClient().login('admin@demo.com');
    const riders = ok(await admin.get('/admin/users?role=rider')).users;
    const me = riders.find((u: any) => u.email === 'rest@ride.com');
    assert.equal(me.rider.status, 'break');
    fails(await admin.post(`/admin/orders/${id}/assign`, { riderId: me.id }), 409, 'on_break');

    const back = ok(await rider.patch('/rider/status', { status: 'online' })).profile;
    assert.equal(back.status, 'online');
    assert.equal(back.breakStartedAt, null);
    ok(await rider.post(`/rider/orders/${id}/claim`));
    fails(await rider.patch('/rider/status', { status: 'break' }), 409, 'rider_busy'); // finish the delivery first
  });

  test('riders work only in the Rider app, unless the owner allows the website', async () => {
    const web = newClient();
    const blocked = fails(await web.post('/auth/login', { email: 'rider@demo.com', password: 'demo1234' }), 403, 'use_rider_app');
    assert.match(blocked.message, /Rider app/);

    const appRider = newClient().asApp('rider');
    const signedIn = ok(await appRider.post('/auth/login', { email: 'rider@demo.com', password: 'demo1234', role: 'rider' }));
    assert.ok(signedIn.token, 'the app gets a token instead of a cookie');
    assert.equal(appRider.cookie(), '');
    ok(await appRider.get('/rider/me'));

    // The same token without the app header (a browser) is refused.
    fails(await newClient().send('GET', '/rider/me', undefined, { authorization: `Bearer ${signedIn.token}` }), 403, 'use_rider_app');

    const owner = await newClient().login('owner@demo.com');
    const { settings } = ok(await owner.get('/owner/settings'));
    ok(await owner.put('/owner/settings', { ...settings, riderWebAccess: true }));
    await newClient().login('rider@demo.com');
    ok(await owner.put('/owner/settings', { ...settings, riderWebAccess: false }));
  });

  test('iPhone riders use the website, because there is no iPhone app yet', async () => {
    const iphone = {
      'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/131.0 Mobile/15E148 Safari/604.1',
    };
    const res = await newClient().send('POST', '/auth/login', { email: 'rider@demo.com', password: 'demo1234', role: 'rider' }, iphone);
    assert.equal(res.status, 200, JSON.stringify(res.data));
    // iPads report a Mac browser, so the page tells the server it runs on iOS.
    const ipad = await newClient().send(
      'POST',
      '/auth/login',
      { email: 'rider@demo.com', password: 'demo1234', role: 'rider' },
      { 'x-client-os': 'ios' },
    );
    assert.equal(ipad.status, 200, JSON.stringify(ipad.data));
  });

  test('each app accepts only its own people', async () => {
    fails(await newClient().asApp('customer').post('/auth/login', { email: 'owner@demo.com', password: 'demo1234' }), 403, 'wrong_app');
    fails(
      await newClient().asApp('partner').post('/auth/login', {
        email: 'customer@demo.com',
        password: 'demo1234',
      }),
      403,
      'wrong_app',
    );
    const wrong = fails(await newClient().asApp('partner').post('/auth/login', { email: 'rider@demo.com', password: 'demo1234' }), 403, 'wrong_app');
    assert.equal(wrong.details.app, 'rider');
    for (const email of ['partner@demo.com', 'admin@demo.com', 'owner@demo.com']) await newClient().asApp('partner').login(email);
    const customer = await newClient().asApp('customer').login('customer@demo.com');
    ok(await customer.get('/me/orders'));
  });

  test('the apps may call the API from their own address', async () => {
    for (const origin of ['capacitor://localhost', 'https://localhost']) {
      const res = await app.request('/api/auth/login', {
        method: 'OPTIONS',
        headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,x-app-kind,content-type,x-requested-with' },
      });
      assert.equal(res.headers.get('access-control-allow-origin'), origin);
      assert.match(res.headers.get('access-control-allow-headers') ?? '', /x-app-kind/i);
    }
    const other = await app.request('/api/config', { headers: { origin: 'https://evil.example' } });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
  });
});

