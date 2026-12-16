// Rider rules: work only with location on, breaks, and no giving orders back.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { client, fails, ok, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

let ip = 0;
const newClient = () => client(app, `10.5.0.${++ip}`);
const HERE = { lat: 18.53, lng: 73.88 };

async function newRider(email: string) {
  const admin = await newClient().login('admin@demo.com');
  ok(await admin.post('/admin/users', { role: 'rider', name: 'Test Rider', email, phone: '9822233344', password: 'password123', vehicleNumber: 'MH12AB0001' }), 201);
  return newClient().login(email, 'password123');
}

/** A placed and accepted order, ready for a rider. */
async function acceptedOrder(tag: string) {
  const customer = newClient();
  ok(await customer.post('/auth/register', { name: 'Hungry', email: `${tag}@eat.com`, phone: '9811122233', password: 'password123' }), 201);
  const { address } = ok(
    await customer.post('/me/addresses', { label: 'Home', recipientName: 'Hungry', phone: '9811122233', line1: '1 Road', line2: '', city: 'Pune', pincode: '411001', lat: 18.539, lng: 73.889 }),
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
    ok(await partner.post(`/partner/orders/${id}/status`, { status: 'preparing' }));
    await makeLocationOld('loc@ride.com');
    fails(await rider.post(`/rider/orders/${id}/pickup`), 409, 'location_required');
    ok(await rider.post('/rider/location', HERE));
    ok(await rider.post(`/rider/orders/${id}/pickup`));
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
});
