// The life of an order, and who is allowed to see what.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { client, fails, ok, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

let ipCounter = 0;
const newClient = () => client(app, `10.2.0.${++ipCounter}`);

/** Riders work only with a fresh location, so a test rider sends one first. */
async function riderWithLocation(email: string) {
  const rider = await newClient().asApp('rider').login(email);
  ok(await rider.post('/rider/location', { lat: 18.53, lng: 73.88 }));
  return rider;
}

async function menuOf(slug: string) {
  const { restaurant } = ok(await newClient().get(`/restaurants/${slug}`));
  const items = restaurant.categories.flatMap((c: any) => c.items);
  return { restaurant, item: (name: string) => items.find((i: any) => i.name === name) };
}

async function newCustomer(email: string) {
  const customer = newClient();
  ok(await customer.post('/auth/register', { name: 'New Customer', email, phone: '9812345678', password: 'password123' }), 201);
  const { address } = ok(
    await customer.post('/me/addresses', {
      label: 'Home',
      recipientName: 'New Customer',
      phone: '9812345678',
      line1: 'Flat 9, Secret Towers',
      line2: 'Hidden Lane',
      city: 'Pune',
      pincode: '411001',
      lat: 18.539,
      lng: 73.889,
    }),
    201,
  );
  return { customer, addressId: address.id as number };
}

let requestCounter = 0;
async function orderBody(addressId: number, extra: Record<string, unknown> = {}) {
  const spice = await menuOf('spice-route-kitchen');
  return {
    restaurantId: spice.restaurant.id,
    lines: [
      { menuItemId: spice.item('Dal Makhani').id, quantity: 1 },
      { menuItemId: spice.item('Butter Naan').id, quantity: 2 },
    ],
    addressId,
    paymentMethod: 'cod',
    clientRequestId: `test-request-${++requestCounter}`,
    // 339 food + 39 delivery + 5 platform + 5% tax on food + 18% tax on the two fees
    expectedTotal: 40787,
    ...extra,
  };
}

describe('pricing and checkout', () => {
  test('the server calculates the bill, including options', async () => {
    const { customer } = await newCustomer('pricing@test.com');
    const spice = await menuOf('spice-route-kitchen');
    const butterChicken = spice.item('Butter Chicken');
    const lines = [{ menuItemId: butterChicken.id, quantity: 2, selections: [{ groupId: 'size', choiceIds: ['large'] }] }];
    const { quote } = ok(await customer.post('/me/quote', { restaurantId: spice.restaurant.id, lines }));
    assert.equal(quote.subtotal, 99800);
    assert.equal(quote.deliveryFee, 0, 'free delivery above ₹499');
    assert.equal(quote.total, 99800 + 500 + 4990 + 90, 'food, platform fee, 5% on food, 18% on the fee');
    assert.deepEqual(quote.lines[0].options, ['Large']);

    // A required option that is missing, or an unknown one, is refused.
    for (const selections of [[], [{ groupId: 'size', choiceIds: ['giant'] }], [{ groupId: 'size', choiceIds: ['large', 'regular'] }]]) {
      const error = fails(
        await customer.post('/me/quote', { restaurantId: spice.restaurant.id, lines: [{ menuItemId: butterChicken.id, quantity: 1, selections }] }),
        409,
        'items_unavailable',
      );
      assert.deepEqual(error.details.menuItemIds, [butterChicken.id]);
    }
  });

  test("items from another restaurant cannot be slipped into a cart", async () => {
    const { customer } = await newCustomer('mixed@test.com');
    const spice = await menuOf('spice-route-kitchen');
    const dosa = await menuOf('dosa-junction');
    fails(
      await customer.post('/me/quote', { restaurantId: spice.restaurant.id, lines: [{ menuItemId: dosa.item('Idli Sambar').id, quantity: 1 }] }),
      409,
      'items_unavailable',
    );
  });

  test('placing the same request twice creates one order, and a stale price is refused', async () => {
    const { customer, addressId } = await newCustomer('once@test.com');
    fails(await customer.post('/me/orders', await orderBody(addressId, { expectedTotal: 100 })), 409, 'price_changed');
    const body = await orderBody(addressId);
    const first = ok(await customer.post('/me/orders', body), 201);
    const second = ok(await customer.post('/me/orders', body), 200);
    assert.equal(first.order.id, second.order.id);
    assert.equal(ok(await customer.get('/me/orders')).total, 1);
  });

  test('closed restaurants, minimum order and far addresses are refused', async () => {
    const { customer, addressId } = await newCustomer('limits@test.com');
    const chai = await menuOf('chai-and-chaat-corner');
    fails(
      await customer.post('/me/orders', await orderBody(addressId, { restaurantId: chai.restaurant.id, lines: [{ menuItemId: chai.item('Pav Bhaji').id, quantity: 1 }] })),
      409,
      'restaurant_closed',
    );
    const spice = await menuOf('spice-route-kitchen');
    fails(
      await customer.post('/me/orders', await orderBody(addressId, { lines: [{ menuItemId: spice.item('Butter Naan').id, quantity: 1 }] })),
      409,
      'below_minimum',
    );
    const { address } = ok(
      await customer.post('/me/addresses', {
        label: 'Far',
        recipientName: 'New Customer',
        phone: '9812345678',
        line1: 'Somewhere',
        city: 'Mumbai',
        pincode: '400001',
        lat: 18.93,
        lng: 72.83,
      }),
      201,
    );
    fails(await customer.post('/me/orders', await orderBody(address.id)), 409, 'not_deliverable');
  });

  test('coupons follow their rules', async () => {
    const { customer, addressId } = await newCustomer('coupon@test.com');
    const body = await orderBody(addressId, { couponCode: 'WELCOME50' });
    const { quote } = ok(await customer.post('/me/quote', body));
    assert.equal(quote.couponMessage, null);
    assert.equal(quote.discount, 10000, 'capped at ₹100');
    ok(await customer.post('/me/orders', { ...body, expectedTotal: quote.total }), 201);
    const again = ok(await customer.post('/me/quote', body)).quote;
    assert.equal(again.discount, 0);
    assert.match(again.couponMessage, /first order/);
    const small = ok(await customer.post('/me/quote', { ...body, couponCode: 'flat75' })).quote;
    assert.match(small.couponMessage, /more to use FLAT75/);
    assert.match(ok(await customer.post('/me/quote', { ...body, couponCode: 'NOPE' })).quote.couponMessage, /not valid/);
  });
});

describe('order life cycle', () => {
  test('placed → accepted → ready → picked up → delivered → rated', async () => {
    const { customer, addressId } = await newCustomer('life@test.com');
    const partner = await newClient().login('partner@demo.com');
    const rider = await riderWithLocation('rider@demo.com');

    const { order } = ok(await customer.post('/me/orders', await orderBody(addressId, { instructions: 'Less spicy' })), 201);
    assert.match(order.deliveryOtp, /^\d{4}$/);
    const id = order.id;

    // The kitchen sees the order and the cooking note, but not the address, phone or delivery code.
    const kitchen = ok(await partner.get('/partner/orders'));
    const incoming = kitchen.details.find((o: any) => o.id === id);
    assert.equal(incoming.instructions, 'Less spicy');
    assert.equal(incoming.deliveryOtp, null);
    assert.equal(incoming.address.line1, '');
    assert.equal(incoming.customer.phone, '');
    assert.equal(incoming.bill.total, 33900);
    assert.equal(kitchen.items.find((o: any) => o.id === id).total, 33900);

    fails(await partner.post(`/partner/orders/${id}/status`, { status: 'ready' }), 409, 'invalid_transition');
    ok(await partner.post(`/partner/orders/${id}/status`, { status: 'accepted' }));
    ok(await partner.post(`/partner/orders/${id}/status`, { status: 'accepted' })); // double tap is harmless
    fails(await customer.post(`/me/orders/${id}/cancel`), 409, 'invalid_transition');

    // The rider sees the job without the exact address, then takes it.
    const { jobs } = ok(await rider.get('/rider/orders/available'));
    const job = jobs.find((j: any) => j.id === id);
    assert.ok(job, 'job is listed');
    assert.ok(!JSON.stringify(job).includes('Secret Towers'));
    const claimed = ok(await rider.post(`/rider/orders/${id}/claim`)).order;
    assert.equal(claimed.address.line1, 'Flat 9, Secret Towers');
    assert.equal(claimed.customer.phone, '9812345678');
    assert.equal(claimed.deliveryOtp, null);

    fails(await rider.post(`/rider/orders/${id}/deliver`, { otp: order.deliveryOtp }), 409, 'invalid_transition');
    fails(await rider.post(`/rider/orders/${id}/pickup`), 409, 'invalid_transition');
    ok(await partner.post(`/partner/orders/${id}/status`, { status: 'preparing' }));
    ok(await partner.post(`/partner/orders/${id}/status`, { status: 'ready' }));
    fails(await rider.patch('/rider/status', { isOnline: false }), 409);
    ok(await rider.post(`/rider/orders/${id}/pickup`));
    ok(await rider.post('/rider/location', { lat: 18.537, lng: 73.89 }));

    const tracking = ok(await customer.get(`/me/orders/${id}`)).order;
    assert.equal(tracking.status, 'picked_up');
    assert.equal(tracking.rider.name, 'Ravi Jadhav');
    assert.equal(tracking.rider.lat, 18.537);

    const wrong = order.deliveryOtp === '1234' ? '4321' : '1234';
    fails(await rider.post(`/rider/orders/${id}/deliver`, { otp: wrong }), 400);
    const done = ok(await rider.post(`/rider/orders/${id}/deliver`, { otp: order.deliveryOtp })).order;
    assert.equal(done.status, 'delivered');
    assert.equal(done.paymentStatus, 'paid');
    assert.equal(done.customer.phone, '', 'phone is hidden once delivered');

    const after = ok(await customer.get(`/me/orders/${id}`)).order;
    assert.equal(after.deliveryOtp, null);
    assert.equal(after.rider.lat, null);
    assert.equal(after.rider.phone, '');
    ok(await customer.post(`/me/orders/${id}/review`, { rating: 5, riderRating: 5, comment: 'Great' }), 201);
    fails(await customer.post(`/me/orders/${id}/review`, { rating: 1 }), 409);

    const earnings = ok(await rider.get('/rider/earnings')).earnings;
    assert.ok(earnings.today.deliveries >= 1);
    assert.ok(earnings.today.earnings >= 3500);
  });

  test('the delivery code cannot be guessed by trying many times', async () => {
    const { customer, addressId } = await newCustomer('otp@test.com');
    const partner = await newClient().login('partner@demo.com');
    const rider = await riderWithLocation('rider@demo.com');
    const { order } = ok(await customer.post('/me/orders', await orderBody(addressId)), 201);
    ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'accepted' }));
    ok(await rider.post(`/rider/orders/${order.id}/claim`));
    ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'preparing' }));
    ok(await rider.post(`/rider/orders/${order.id}/pickup`), 200); // allowed even if the kitchen skipped "ready"
    const wrong = order.deliveryOtp === '0000' ? '1111' : '0000';
    for (let i = 0; i < 8; i++) fails(await rider.post(`/rider/orders/${order.id}/deliver`, { otp: wrong }), 400);
    fails(await rider.post(`/rider/orders/${order.id}/deliver`, { otp: order.deliveryOtp }), 429);
    const admin = await newClient().login('admin@demo.com');
    ok(await admin.post(`/admin/orders/${order.id}/status`, { status: 'delivered' }));
  });

  test('two riders cannot take the same order, and each can carry only two', async () => {
    const partner = await newClient().login('partner@demo.com');
    const ravi = await riderWithLocation('rider@demo.com');
    const imran = await riderWithLocation('rider2@demo.com');
    const ids: number[] = [];
    for (let i = 0; i < 4; i++) {
      const { customer, addressId } = await newCustomer(`many${i}@test.com`);
      const { order } = ok(await customer.post('/me/orders', await orderBody(addressId)), 201);
      ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'accepted' }));
      ids.push(order.id);
    }
    const race = await Promise.all([ravi.post(`/rider/orders/${ids[0]}/claim`), imran.post(`/rider/orders/${ids[0]}/claim`)]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    // Imran already carries one seeded order. Fill both riders up to two.
    const results = [];
    for (const id of ids.slice(1)) results.push(await ravi.post(`/rider/orders/${id}/claim`));
    assert.ok(results.some((r) => r.status === 409 && r.data.error.code === 'rider_busy'), JSON.stringify(results.map((r) => r.data)));
    const active = ok(await ravi.get('/rider/orders/active')).orders;
    assert.equal(active.length, 2);
    // Riders cannot give an order back; only an admin can change the rider.
    fails(await ravi.post(`/rider/orders/${active[0].id}/release`), 404);
    assert.equal(ok(await ravi.get('/rider/orders/active')).orders.length, 2);
  });

  test('an offline rider sees no jobs and cannot claim', async () => {
    const admin = await newClient().login('admin@demo.com');
    ok(await admin.post('/admin/users', { role: 'rider', name: 'Offline Rider', email: 'off@test.com', phone: '9822222222', password: 'password123', vehicleNumber: 'MH12ZZ1111' }), 201);
    const rider = await newClient().asApp('rider').login('off@test.com', 'password123');
    ok(await rider.post('/rider/location', { lat: 18.53, lng: 73.88 }));
    assert.deepEqual(ok(await rider.get('/rider/orders/available')).jobs, []);
    fails(await rider.post('/rider/orders/1001/claim'), 409, 'offline');
  });
});
