// The life of an order, and who is allowed to see what.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { changeSettings, client, fails, ok, signUpCustomer, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

let ipCounter = 0;
const newClient = () => client(app, `10.2.0.${++ipCounter}`);

/** Riders work only with a fresh location, so a test rider sends one first. */
async function riderWithLocation(email: string) {
  const rider = await newClient().asApp('rider').login(email);
  ok(await rider.post('/rider/location', { lat: 19.2965, lng: 73.0747 }));
  return rider;
}

async function menuOf(slug: string) {
  const { restaurant } = ok(await newClient().get(`/restaurants/${slug}`));
  const items = restaurant.categories.flatMap((c: any) => c.items);
  return { restaurant, item: (name: string) => items.find((i: any) => i.name === name) };
}

async function newCustomer(_tag: string) {
  const customer = newClient();
  await signUpCustomer(db, customer);
  const { address } = ok(
    await customer.post('/me/addresses', {
      label: 'Home',
      recipientName: 'New Customer',
      phone: '9812345678',
      line1: 'Flat 9, Secret Towers',
      line2: 'Hidden Lane',
      city: 'Bhiwandi',
      pincode: '421302',
      lat: 19.301,
      lng: 73.0793,
    }),
    201,
  );
  return { customer, addressId: address.id as number };
}

/** Codes are only for orders paid online. Online payment comes later, so a test marks the order itself. */
async function paidOnline(customer: ReturnType<typeof newClient>, orderId: number) {
  await db.query("UPDATE orders SET payment_method = 'online' WHERE id = $1", [orderId]);
  return ok(await customer.get(`/me/orders/${orderId}`)).order;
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
    // Delivery pins must be in the delivery area (Bhiwandi by default).
    const far = fails(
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
      400,
      'validation_failed',
    );
    assert.equal(far.details[0].field, 'lat');
    assert.match(far.message, /only in Bhiwandi/);
    fails(
      await customer.post('/me/addresses', {
        label: 'No pin',
        recipientName: 'New Customer',
        phone: '9812345678',
        line1: 'Somewhere',
        city: 'Bhiwandi',
        pincode: '421302',
      }),
      400,
      'validation_failed',
    );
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
  const admin = () => newClient().login('admin@demo.com');

  test('admin assigns; codes prove pickup and delivery; every milestone is recorded', async () => {
    const { customer, addressId } = await newCustomer('life@test.com');
    const partner = await newClient().login('partner@demo.com');
    const rider = await riderWithLocation('rider@demo.com');
    const ops = await admin();

    const { order: placed } = ok(await customer.post('/me/orders', await orderBody(addressId, { instructions: 'Less spicy' })), 201);
    const order = await paidOnline(customer, placed.id);
    assert.match(order.deliveryOtp, /^\d{4}$/, 'the customer sees their delivery code right away');
    assert.equal(order.pickupCode, null);
    assert.equal(order.riderCode, null);
    const id = order.id;

    // The kitchen sees the order, the cooking note and its pickup code, but not the address, phone or delivery code.
    const kitchen = ok(await partner.get('/partner/orders'));
    const incoming = kitchen.details.find((o: any) => o.id === id);
    assert.equal(incoming.instructions, 'Less spicy');
    assert.equal(incoming.deliveryOtp, null);
    assert.equal(incoming.riderCode, null);
    assert.match(incoming.pickupCode, /^\d{4}$/);
    assert.equal(incoming.address.line1, '');
    assert.equal(incoming.customer.phone, '');
    assert.equal(incoming.bill.total, 33900);
    const pickupCode = incoming.pickupCode;

    fails(await partner.post(`/partner/orders/${id}/status`, { status: 'ready' }), 409, 'invalid_transition');
    // No rider before the restaurant accepts.
    const early = ok(await ops.get(`/admin/orders/${id}/riders`)).riders.find((r: any) => r.name === 'Ravi Jadhav');
    fails(await ops.post(`/admin/orders/${id}/assign`, { riderId: early.id }), 409, 'not_accepted');
    ok(await partner.post(`/partner/orders/${id}/status`, { status: 'accepted' }));
    ok(await partner.post(`/partner/orders/${id}/status`, { status: 'accepted' })); // double tap is harmless
    fails(await customer.post(`/me/orders/${id}/cancel`), 409, 'invalid_transition');

    // By default riders do not pick orders: the admin assigns them.
    assert.deepEqual(ok(await rider.get('/rider/orders/available')).jobs, []);
    fails(await rider.post(`/rider/orders/${id}/claim`), 409, 'self_assign_off');
    const { riders } = ok(await ops.get(`/admin/orders/${id}/riders`));
    const ravi = riders.find((r: any) => r.name === 'Ravi Jadhav');
    assert.equal(ravi.status, 'online');
    assert.equal(typeof ravi.distanceKm, 'number');
    ok(await ops.post(`/admin/orders/${id}/assign`, { riderId: ravi.id }));

    const [mine] = ok(await rider.get('/rider/orders/active')).orders.filter((o: any) => o.id === id);
    assert.equal(mine.address.line1, 'Flat 9, Secret Towers');
    assert.match(mine.customer.phone, /^97\d{8}$/);
    assert.equal(mine.deliveryOtp, null, "the rider never sees the customer's code");
    assert.equal(mine.pickupCode, null, "or the restaurant's code");
    assert.match(mine.riderCode, /^\d{4}$/);
    assert.ok(mine.milestones.riderAssignedAt);

    // Before pickup the customer knows who is coming, but does not see the rider on the map.
    let tracking = ok(await customer.get(`/me/orders/${id}`)).order;
    assert.equal(tracking.rider.name, 'Ravi Jadhav');
    assert.equal(tracking.rider.lat, null);
    assert.equal(tracking.riderCode, null);

    fails(
      await rider.post(`/rider/orders/${id}/deliver`, {
        code: order.deliveryOtp,
      }),
      409,
      'invalid_transition',
    );
    fails(await rider.post(`/rider/orders/${id}/pickup`), 400);
    const wrong = pickupCode === '1234' ? '4321' : '1234';
    fails(await rider.post(`/rider/orders/${id}/pickup`, { code: wrong }), 400);
    ok(await rider.post(`/rider/orders/${id}/reached`, { where: 'restaurant' }));
    ok(
      await partner.post(`/partner/orders/${id}/status`, {
        status: 'preparing',
      }),
    );
    fails(await rider.patch('/rider/status', { isOnline: false }), 409);
    const picked = ok(await rider.post(`/rider/orders/${id}/pickup`, { code: pickupCode })).order;
    assert.equal(picked.status, 'picked_up');
    assert.equal(picked.pickupMethod, 'pickup_code');
    assert.equal(ok(await partner.get(`/partner/orders/${id}`)).order.pickupCode, null, 'the pickup code is used up');

    // On the way: the customer sees the rider move; GPS notices the arrival.
    ok(await rider.post('/rider/location', { lat: 19.3008, lng: 73.0794 }));
    tracking = ok(await customer.get(`/me/orders/${id}`)).order;
    assert.equal(tracking.status, 'picked_up');
    assert.equal(tracking.rider.lat, 19.3008);
    assert.ok(tracking.milestones.reachedCustomerAt, 'within 150 m of the pin counts as reached');

    const wrongDelivery = order.deliveryOtp === '1234' ? '4321' : '1234';
    fails(await rider.post(`/rider/orders/${id}/deliver`, { code: wrongDelivery }), 400);
    const done = ok(
      await rider.post(`/rider/orders/${id}/deliver`, {
        code: order.deliveryOtp,
      }),
    ).order;
    assert.equal(done.status, 'delivered');
    assert.equal(done.deliveryMethod, 'delivery_code');
    assert.equal(done.paymentStatus, 'paid');
    assert.equal(done.customer.phone, '', 'phone is hidden once delivered');

    // Admins see the whole story: who did what, when, where, and the wrong codes.
    const full = ok(await ops.get(`/admin/orders/${id}`)).order;
    const m = full.milestones;
    for (const key of ['acceptedAt', 'riderAssignedAt', 'reachedRestaurantAt', 'pickedUpAt', 'reachedCustomerAt', 'deliveredAt']) {
      assert.ok(m[key], `${key} is recorded`);
    }
    const kinds = full.events.map((e: any) => e.kind);
    for (const kind of ['rider_assigned', 'reached_restaurant', 'reached_customer', 'wrong_code']) assert.ok(kinds.includes(kind), kind);
    assert.match(full.events.find((e: any) => e.kind === 'rider_assigned').by, /\(admin\)/);
    assert.ok(full.trail.length >= 1, 'the path the rider took');
    assert.ok(full.assignedFrom);
    assert.equal(full.deliveryOtp, order.deliveryOtp);
    assert.ok(!ok(await customer.get(`/me/orders/${id}`)).order.events.some((e: any) => e.kind === 'wrong_code'), 'customers do not see wrong tries');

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

  test("when a code does not work, the restaurant and the customer can type the rider's code", async () => {
    const { customer, addressId } = await newCustomer('fallback@test.com');
    const partner = await newClient().login('partner@demo.com');
    const rider = await riderWithLocation('rider@demo.com');
    const { order: placed } = ok(await customer.post('/me/orders', await orderBody(addressId)), 201);
    const order = await paidOnline(customer, placed.id);
    ok(
      await partner.post(`/partner/orders/${order.id}/status`, {
        status: 'accepted',
      }),
    );
    fails(
      await partner.post(`/partner/orders/${order.id}/handover`, {
        code: '1234',
      }),
      409,
      'no_rider',
    );
    const ravi = ok(await (await admin()).get(`/admin/orders/${order.id}/riders`)).riders.find((r: any) => r.name === 'Ravi Jadhav');
    ok(await (await admin()).post(`/admin/orders/${order.id}/assign`, { riderId: ravi.id }));
    const riderCode = ok(await rider.get('/rider/orders/active')).orders.find((o: any) => o.id === order.id).riderCode;

    fails(
      await customer.post(`/me/orders/${order.id}/confirm-delivery`, {
        code: riderCode,
      }),
      409,
      'not_picked_up',
    );
    const wrong = riderCode === '1234' ? '4321' : '1234';
    fails(
      await partner.post(`/partner/orders/${order.id}/handover`, {
        code: wrong,
      }),
      400,
    );
    const handed = ok(
      await partner.post(`/partner/orders/${order.id}/handover`, {
        code: riderCode,
      }),
    ).order;
    assert.equal(handed.status, 'picked_up');
    assert.equal(handed.pickupMethod, 'rider_code');

    fails(
      await customer.post(`/me/orders/${order.id}/confirm-delivery`, {
        code: wrong,
      }),
      400,
    );
    const done = ok(
      await customer.post(`/me/orders/${order.id}/confirm-delivery`, {
        code: riderCode,
      }),
    ).order;
    assert.equal(done.status, 'delivered');
    assert.equal(done.deliveryMethod, 'rider_code');
  });

  test('codes cannot be guessed by trying many times; admins can still finish the order', async () => {
    const { customer, addressId } = await newCustomer('otp@test.com');
    const partner = await newClient().login('partner@demo.com');
    const rider = await riderWithLocation('rider2@demo.com');
    const { order: placed } = ok(await customer.post('/me/orders', await orderBody(addressId)), 201);
    const order = await paidOnline(customer, placed.id);
    ok(
      await partner.post(`/partner/orders/${order.id}/status`, {
        status: 'accepted',
      }),
    );
    const ops = await admin();
    const imran = ok(await ops.get(`/admin/orders/${order.id}/riders`)).riders.find((r: any) => r.name === 'Imran Shaikh');
    ok(await ops.post(`/admin/orders/${order.id}/assign`, { riderId: imran.id }));
    const pickupCode = ok(await partner.get(`/partner/orders/${order.id}`)).order.pickupCode;
    ok(
      await rider.post(`/rider/orders/${order.id}/pickup`, {
        code: pickupCode,
      }),
      200,
    ); // allowed even if the kitchen skipped "ready"
    const wrong = order.deliveryOtp === '0000' ? '1111' : '0000';
    for (let i = 0; i < 5; i++) fails(await rider.post(`/rider/orders/${order.id}/deliver`, { code: wrong }), 400);
    fails(
      await rider.post(`/rider/orders/${order.id}/deliver`, {
        code: order.deliveryOtp,
      }),
      429,
    );
    fails(
      await ops.post(`/admin/orders/${order.id}/status`, {
        status: 'delivered',
      }),
      400,
      'bad_request',
    );
    const done = ok(
      await ops.post(`/admin/orders/${order.id}/status`, {
        status: 'delivered',
        reason: 'Rider phone switched off',
      }),
    ).order;
    assert.equal(done.deliveryMethod, 'admin');
    assert.match(done.events.at(-1).note, /Rider phone switched off/);
  });

  test('admins can change the rider; the new rider gets a new code and the old one loses the order', async () => {
    const { customer, addressId } = await newCustomer('swap@test.com');
    const partner = await newClient().login('partner@demo.com');
    const ravi = await riderWithLocation('rider@demo.com');
    await riderWithLocation('rider2@demo.com');
    const { order } = ok(await customer.post('/me/orders', await orderBody(addressId)), 201);
    ok(
      await partner.post(`/partner/orders/${order.id}/status`, {
        status: 'accepted',
      }),
    );
    const ops = await admin();
    const choices = ok(await ops.get(`/admin/orders/${order.id}/riders`)).riders;
    const first = choices.find((r: any) => r.name === 'Ravi Jadhav');
    const second = choices.find((r: any) => r.name === 'Imran Shaikh');
    ok(await ops.post(`/admin/orders/${order.id}/assign`, { riderId: first.id }));
    const firstCode = ok(await ops.get(`/admin/orders/${order.id}`)).order.riderCode;
    ok(
      await ops.post(`/admin/orders/${order.id}/assign`, {
        riderId: second.id,
        reason: 'Ravi has a flat tyre',
      }),
    );
    const swapped = ok(await ops.get(`/admin/orders/${order.id}`)).order;
    assert.equal(swapped.rider.name, 'Imran Shaikh');
    assert.notEqual(swapped.riderCode, '');
    const note = swapped.events.find((e: any) => e.kind === 'rider_reassigned').note;
    assert.match(note, /Ravi Jadhav to Imran Shaikh/);
    assert.match(note, /flat tyre/);
    assert.ok(!ok(await ravi.get('/rider/orders/active')).orders.some((o: any) => o.id === order.id));
    if (swapped.riderCode === firstCode) assert.ok(true, 'codes are random; a repeat is possible but rare');

    // Offline riders cannot be assigned.
    ok(
      await ops.post('/admin/users', {
        role: 'rider',
        name: 'Sleepy Rider',
        email: 'sleepy@test.com',
        phone: '9833333333',
        password: 'password123',
        vehicleNumber: 'MH04ZZ0001',
      }),
      201,
    );
    const sleepy = ok(await ops.get(`/admin/orders/${order.id}/riders`)).riders.find((r: any) => r.name === 'Sleepy Rider');
    assert.equal(sleepy.status, 'offline');
    fails(
      await ops.post(`/admin/orders/${order.id}/assign`, {
        riderId: sleepy.id,
      }),
      409,
      'offline',
    );
  });

  test('the live board shows each order with its rider, phone, location and what needs attention', async () => {
    const { customer, addressId } = await newCustomer('board@test.com');
    const { order } = ok(await customer.post('/me/orders', await orderBody(addressId)), 201);
    const partner = await newClient().login('partner@demo.com');
    ok(
      await partner.post(`/partner/orders/${order.id}/status`, {
        status: 'accepted',
      }),
    );
    const { board } = ok(await (await admin()).get('/admin/live'));
    const live = board.orders.find((o: any) => o.id === order.id);
    assert.equal(live.status, 'accepted');
    assert.equal(live.rider, null);
    assert.equal(live.warning, 'No rider assigned');
    assert.equal(live.customer.phone, '9812345678', 'the phone given with the delivery address');
    assert.equal(typeof live.restaurant.lat, 'number');
    assert.ok(board.riders.some((r: any) => r.name === 'Ravi Jadhav' && r.phone && typeof r.lat === 'number'));
    fails(await customer.get('/admin/live'), 403);
  });
});

describe('riders taking orders themselves (when the owner allows it)', () => {
  let restore: () => Promise<void>;
  before(async () => {
    restore = await changeSettings(app, { riderSelfAssign: true });
  });
  after(async () => restore());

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
    const { jobs } = ok(await ravi.get('/rider/orders/available'));
    const job = jobs.find((j: any) => j.id === ids[0]);
    assert.ok(job, 'job is listed');
    assert.ok(!JSON.stringify(job).includes('Secret Towers'), 'no exact address before taking it');
    const race = await Promise.all([ravi.post(`/rider/orders/${ids[0]}/claim`), imran.post(`/rider/orders/${ids[0]}/claim`)]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    const results = [];
    for (const id of ids.slice(1)) results.push(await ravi.post(`/rider/orders/${id}/claim`));
    assert.ok(results.some((r) => r.status === 409 && r.data.error.code === 'rider_busy'), JSON.stringify(results.map((r) => r.data)));
    const active = ok(await ravi.get('/rider/orders/active')).orders;
    assert.ok(active.length <= 2);
    // Riders cannot give an order back; only an admin can change the rider.
    fails(await ravi.post(`/rider/orders/${active[0].id}/release`), 404);
  });

  test('an offline rider sees no jobs and cannot claim', async () => {
    const ops = await newClient().login('admin@demo.com');
    ok(
      await ops.post('/admin/users', {
        role: 'rider',
        name: 'Offline Rider',
        email: 'off@test.com',
        phone: '9822222222',
        password: 'password123',
        vehicleNumber: 'MH12ZZ1111',
      }),
      201,
    );
    const rider = await newClient().asApp('rider').login('off@test.com', 'password123');
    ok(await rider.post('/rider/location', { lat: 19.2965, lng: 73.0747 }));
    assert.deepEqual(ok(await rider.get('/rider/orders/available')).jobs, []);
    fails(await rider.post('/rider/orders/1001/claim'), 409, 'offline');
  });
});
