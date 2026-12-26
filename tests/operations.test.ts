// Approval by an admin, the zone, riders' photos and activity, cash handovers, and the restaurant switches.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { bearing, BHIWANDI_ZONE, inServiceArea } from '../shared/geo.ts';
import type { Db } from '../server/db/types.ts';
import { DEFAULT_SETTINGS } from '../server/services/settings.ts';
import { changeSettings, client, fails, ok, otpLogin, signUpCustomer, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp({ orderApproval: true })));
after(() => db.close());

let ips = 0;
const newClient = () => client(app, `10.8.0.${++ips}`);
const login = (who: string) => newClient().login(`${who}@demo.com`);
const riderLogin = (who = 'rider') => newClient().asApp('rider').login(`${who}@demo.com`);
const HERE = { lat: 19.2965, lng: 73.0747 };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
let requests = 0;

async function newOrder() {
  const customer = newClient();
  await signUpCustomer(db, customer);
  const { address } = ok(
    await customer.post('/me/addresses', {
      label: 'Home',
      recipientName: 'Asha',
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
  const { restaurant } = ok(await customer.get('/restaurants/spice-route-kitchen'));
  const dal = restaurant.categories.flatMap((c: any) => c.items).find((i: any) => i.name === 'Dal Makhani');
  const cart = { restaurantId: restaurant.id, lines: [{ menuItemId: dal.id, quantity: 1 }], addressId: address.id };
  const { quote } = ok(await customer.post('/me/quote', cart));
  const { order } = ok(
    await customer.post('/me/orders', { ...cart, paymentMethod: 'cod', clientRequestId: `operations-${++requests}`, expectedTotal: quote.total }),
    201,
  );
  return { customer, order };
}

/** Through every step, to a delivered cash order. */
async function deliver(rider: Awaited<ReturnType<typeof riderLogin>>, name = 'Ravi Jadhav') {
  const { order, customer } = await newOrder();
  const admin = await login('admin');
  const partner = await login('partner');
  ok(await rider.post('/rider/location', HERE));
  ok(await admin.post(`/admin/orders/${order.id}/status`, { status: 'placed' }));
  ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'accepted' }));
  const riderId = ok(await admin.get(`/admin/orders/${order.id}/riders`)).riders.find((r: any) => r.name === name).id;
  ok(await admin.post(`/admin/orders/${order.id}/assign`, { riderId }));
  ok(await rider.post('/rider/location', HERE)); // the path of an order is kept
  ok(await rider.post(`/rider/orders/${order.id}/pickup`));
  ok(await rider.post(`/rider/orders/${order.id}/deliver`));
  return { order, customer, riderId: riderId as number };
}

describe('approval', () => {
  test('admin first, then the restaurant, then the customer sees it confirmed', async () => {
    const { customer, order } = await newOrder();
    assert.equal(order.status, 'pending');
    assert.equal(order.milestones.approvedAt, null);
    const partner = await login('partner');
    const admin = await login('admin');
    const seen = async () => ok(await partner.get('/partner/orders?scope=active')).items.some((o: any) => o.id === order.id);

    // The restaurant knows nothing about it yet.
    assert.equal(await seen(), false);
    fails(await partner.get(`/partner/orders/${order.id}`), 404);
    fails(await partner.post(`/partner/orders/${order.id}/status`, { status: 'accepted' }), 404);
    // Admins are told, cannot skip the restaurant, and cannot assign a rider yet.
    const waiting = ok(await admin.get('/admin/overview')).overview.approvals.find((o: any) => o.id === order.id);
    assert.deepEqual([waiting.orderNo, waiting.restaurantName, waiting.itemCount], [order.orderNo, 'Spice Route Kitchen', 1]);
    fails(await admin.post(`/admin/orders/${order.id}/status`, { status: 'accepted' }), 409, 'invalid_transition');
    const rider = ok(await admin.get(`/admin/orders/${order.id}/riders`)).riders[0];
    fails(await admin.post(`/admin/orders/${order.id}/assign`, { riderId: rider.id }), 409, 'not_accepted');
    // Customers cannot approve their own order.
    fails(await customer.post(`/admin/orders/${order.id}/status`, { status: 'placed' }), 403);

    ok(await admin.post(`/admin/orders/${order.id}/status`, { status: 'placed' }));
    assert.equal(await seen(), true);
    assert.equal(ok(await customer.get(`/me/orders/${order.id}`)).order.status, 'placed');
    ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'accepted' }));
    const mine = ok(await customer.get(`/me/orders/${order.id}`)).order;
    assert.equal(mine.status, 'accepted');
    assert.ok(mine.milestones.approvedAt && mine.milestones.acceptedAt);
    const by = ok(await admin.get(`/admin/orders/${order.id}`)).order.events.find((e: any) => e.status === 'placed').by;
    assert.match(by, /\(admin\)$/, 'who approved it is kept');
  });

  test('declined by the admin: the restaurant never sees it, not even in its history', async () => {
    const { customer, order } = await newOrder();
    const admin = await login('admin');
    fails(await admin.post(`/admin/orders/${order.id}/status`, { status: 'cancelled' }), 400);
    ok(await admin.post(`/admin/orders/${order.id}/status`, { status: 'cancelled', reason: 'Wrong address' }));
    assert.equal(ok(await customer.get(`/me/orders/${order.id}`)).order.cancelReason, 'Wrong address');
    const partner = await login('partner');
    assert.ok(!ok(await partner.get('/partner/orders?scope=history')).items.some((o: any) => o.id === order.id));
  });

  test('the customer can cancel while it waits; owners can turn approval off', async () => {
    const { customer, order } = await newOrder();
    ok(await customer.post(`/me/orders/${order.id}/cancel`));
    const restore = await changeSettings(app, { orderApproval: false }, '10.8.9.1');
    const direct = (await newOrder()).order;
    assert.equal(direct.status, 'placed');
    assert.ok(direct.milestones.approvedAt);
    await restore();
  });

  test('the orders list counts each status for the same search', async () => {
    const { order } = await newOrder();
    const admin = await login('admin');
    const all = ok(await admin.get('/admin/orders?status=pending'));
    assert.equal(all.counts.pending, all.total);
    const one = ok(await admin.get(`/admin/orders?status=all&q=${order.orderNo}`));
    assert.deepEqual(one.counts, { pending: 1 });
  });
});

describe('delivery zone', () => {
  const zone = DEFAULT_SETTINGS;
  const at = (lat: number, lng: number) => inServiceArea(zone, { lat, lng });
  test('reaches the four places the owner named, and not much further', () => {
    assert.equal(at(19.2967, 73.0631), true, 'Bhiwandi city centre');
    assert.equal(at(19.32, 73.05), true, 'Katai, north');
    assert.equal(at(19.2675, 73.0861), true, 'Mahindra Happinest, east');
    assert.equal(at(19.2651, 73.0811), true, 'Mahindra Happinest 2');
    assert.equal(at(19.2724, 73.0937), true, 'Saravali, by the Kalyan bypass');
    assert.equal(at(19.2685, 73.0462), true, 'Anjurphata station, south');
    assert.equal(at(19.2922, 73.0396), true, 'Karivali, west');
    assert.equal(at(19.2437, 73.1355), false, 'Kalyan city');
    assert.equal(at(19.2104, 73.0464), false, 'Anjur village');
    assert.equal(at(19.3653, 73.1777), false, 'Aatkoli');
    assert.equal(at(19.2183, 72.9781), false, 'Thane');
  });

  test('owners can move the corners; an address outside is refused', async () => {
    const customer = newClient();
    await signUpCustomer(db, customer);
    const address = {
      label: 'Home',
      recipientName: 'Asha',
      phone: '9811122233',
      line1: '1',
      line2: '',
      city: 'Kalyan',
      pincode: '421301',
      lat: 19.2437,
      lng: 73.1355,
    };
    const outside = await customer.post('/me/addresses', address);
    if (outside.status === 201) {
      const { restaurant } = ok(await customer.get('/restaurants/spice-route-kitchen'));
      const dal = restaurant.categories.flatMap((c: any) => c.items).find((i: any) => i.name === 'Dal Makhani');
      const { quote } = ok(
        await customer.post('/me/quote', {
          restaurantId: restaurant.id,
          lines: [{ menuItemId: dal.id, quantity: 1 }],
          addressId: outside.data.address.id,
        }),
      );
      assert.match(quote.deliveryProblem, /outside our delivery zone/);
    } else assert.match(JSON.stringify(outside.data), /outside our delivery zone/);
    const restore = await changeSettings(
      app,
      { serviceAreaCorners: [...BHIWANDI_ZONE.slice(0, 3), [19.22, 73.16], ...BHIWANDI_ZONE.slice(4)] },
      '10.8.9.2',
    );
    const other = newClient();
    await signUpCustomer(db, other);
    ok(await other.post('/me/addresses', address), 201);
    await restore();
    const owner = await login('owner');
    const { settings } = ok(await owner.get('/owner/settings'));
    fails(await owner.put('/owner/settings', { ...settings, serviceAreaCorners: [[19, 73]] }), 400);
  });
});

describe('riders', () => {
  test('a photo they uploaded is shown to the customer once assigned', async () => {
    const rider = await riderLogin();
    const { url } = ok(await rider.send('POST', '/uploads', PNG, { 'content-type': 'image/png' }), 201);
    ok(await rider.put('/rider/photo', { photoUrl: url }));
    // Not someone else's picture, and not a link to another site.
    const partner = await login('partner');
    const other = ok(await partner.send('POST', '/uploads', PNG, { 'content-type': 'image/png' }), 201).url;
    fails(await rider.put('/rider/photo', { photoUrl: other }), 400);
    fails(await rider.put('/rider/photo', { photoUrl: 'https://example.com/a.png' }), 400);
    const { order, customer } = await deliver(rider);
    assert.equal(ok(await customer.get(`/me/orders/${order.id}`)).order.rider.photoUrl, url);
    // A new picture replaces the old one.
    const next = ok(await rider.send('POST', '/uploads', PNG, { 'content-type': 'image/png' }), 201).url;
    assert.equal(ok(await rider.put('/rider/photo', { photoUrl: next })).profile.photoUrl, next);
    assert.equal((await rider.get(url.replace('/api', ''))).status, 404);
  });

  test('login, online, orders and logout are recorded; the rider and staff see them', async () => {
    const rider = await riderLogin('rider2');
    await db.query("UPDATE orders SET status = 'cancelled' WHERE status = 'ready'"); // the demo order he is carrying
    const { riderId, order } = await deliver(rider, 'Imran Shaikh');
    const admin = await login('admin');
    // The phone moves east: the map arrow points east even without a compass.
    ok(await rider.post('/rider/location', { lat: HERE.lat, lng: HERE.lng + 0.002 }));
    let detail = ok(await admin.get(`/admin/riders/${riderId}`));
    assert.ok(Math.abs(detail.rider.heading - 90) < 2, String(detail.rider.heading));
    ok(await rider.post('/rider/location', { ...HERE, heading: 200, speedKmh: 24 }));
    detail = ok(await admin.get(`/admin/riders/${riderId}`));
    assert.deepEqual([detail.rider.heading, detail.rider.speedKmh], [200, 24]);

    ok(await rider.patch('/rider/status', { status: 'break' }));
    ok(await rider.patch('/rider/status', { status: 'online', ...HERE }));
    const own = ok(await rider.get('/rider/day')).day;
    ok(await rider.post('/auth/logout'));
    detail = ok(await admin.get(`/admin/riders/${riderId}`));
    assert.equal(detail.rider.status, 'offline', 'logged out means not taking orders');
    const kinds = detail.day.moments.map((m: any) => m.kind).reverse();
    for (const kind of ['login', 'assigned', 'picked_up', 'delivered', 'break', 'online', 'logout']) assert.ok(kinds.includes(kind), kind);
    const at = (kind: string) => kinds.lastIndexOf(kind);
    assert.ok(at('login') < at('assigned') && at('delivered') < at('break'), kinds.join());
    assert.equal(kinds.at(-1), 'logout');
    assert.ok(own.moments.some((m: any) => m.orderNo === order.orderNo && m.kind === 'delivered'));
    assert.match(detail.day.moments.at(0).device, /app$/);
    assert.ok(detail.trail.length >= 1);
    // Owners too; other people not.
    ok(await (await login('owner')).get(`/admin/riders/${riderId}?day=2026-01-01`));
    fails(await (await login('partner')).get(`/admin/riders/${riderId}`), 403);
    fails(await admin.get(`/admin/riders/${riderId}?day=yesterday`), 400);
  });

  test('time online is counted between online and break, offline or logout', async () => {
    const rider = newClient().asApp('rider');
    const admin = await login('admin');
    const { id } = ok(await admin.post('/admin/users', { role: 'rider', name: 'Clock Rider', phone: '9812300099', vehicleType: 'bicycle' }), 201);
    await otpLogin(db, rider, 'rider', '9812300099');
    await db.query('DELETE FROM rider_activity WHERE rider_id = $1', [id]);
    for (const [kind, time] of [
      ['online', '2026-01-04 23:00'],
      ['offline', '2026-01-05 00:30'],
      ['login', '2026-01-05 09:00'],
      ['online', '2026-01-05 10:00'],
      ['break', '2026-01-05 11:00'],
      ['online', '2026-01-05 11:15'],
      ['logout', '2026-01-05 12:00'],
    ])
      await db.query("INSERT INTO rider_activity (rider_id, kind, created_at) VALUES ($1, $2, $3::timestamp AT TIME ZONE 'Asia/Kolkata')", [
        id,
        kind,
        time,
      ]);
    assert.equal(ok(await rider.get('/rider/day?day=2026-01-05')).day.onlineMinutes, 30 + 60 + 45);
    assert.equal(ok(await rider.get('/rider/day?day=2026-01-04')).day.onlineMinutes, 60);
  });

  test('an order moved to another rider shows on both days', async () => {
    const [ravi, imran] = [await riderLogin(), await riderLogin('rider2')];
    for (const rider of [ravi, imran]) {
      ok(await rider.post('/rider/location', HERE));
      ok(await rider.patch('/rider/status', { status: 'online', ...HERE }));
    }
    const { order } = await newOrder();
    const admin = await login('admin');
    ok(await admin.post(`/admin/orders/${order.id}/status`, { status: 'placed' }));
    ok(await admin.post(`/admin/orders/${order.id}/status`, { status: 'accepted' }));
    const { riders } = ok(await admin.get(`/admin/orders/${order.id}/riders`));
    const idOf = (name: string) => riders.find((r: any) => r.name === name).id;
    ok(await admin.post(`/admin/orders/${order.id}/assign`, { riderId: idOf('Ravi Jadhav') }));
    ok(await admin.post(`/admin/orders/${order.id}/assign`, { riderId: idOf('Imran Shaikh') }));
    const steps = async (rider: typeof ravi) =>
      ok(await rider.get('/rider/day'))
        .day.moments.filter((m: any) => m.orderId === order.id)
        .map((m: any) => m.kind);
    assert.deepEqual(await steps(ravi), ['removed', 'assigned']);
    assert.deepEqual(await steps(imran), ['assigned']);
    ok(await admin.post(`/admin/orders/${order.id}/status`, { status: 'cancelled', reason: 'Test' }));
  });
});

describe('cash handover', () => {
  test('the rider asks, staff approve, and who approved it is kept', async () => {
    const rider = await riderLogin();
    ok(await rider.patch('/rider/status', { status: 'online', ...HERE }));
    const { riderId } = await deliver(rider);
    const cash = async () => ok(await rider.get('/rider/earnings')).earnings.cashInHand as number;
    const before = await cash();
    assert.ok(before > 10000);
    fails(await rider.post('/rider/handovers', { amount: before + 100 }), 400);
    fails(await rider.post('/rider/handovers', { amount: 0 }), 400);
    const { handover } = ok(await rider.post('/rider/handovers', { amount: 10000, note: 'Evening shift' }), 201);
    fails(await rider.post('/rider/handovers', { amount: 100 }), 409, 'handover_pending');
    assert.equal(await cash(), before, 'nothing changes until it is approved');
    assert.equal(ok(await rider.get('/rider/earnings')).earnings.pendingHandover.amount, 10000);

    const admin = await login('admin');
    const owner = await login('owner');
    assert.deepEqual(
      ok(await admin.get('/admin/overview')).overview.handovers.map((h: any) => [h.riderName, h.amount]),
      [['Ravi Jadhav', 10000]],
    );
    fails(await rider.post(`/admin/handovers/${handover.id}/decide`, { approve: true }), 403);
    ok(await admin.post(`/admin/handovers/${handover.id}/decide`, { approve: true }));
    fails(await owner.post(`/admin/handovers/${handover.id}/decide`, { approve: true }), 409, 'already_decided');
    assert.equal(await cash(), before - 10000);
    const [mine] = ok(await rider.get('/rider/handovers')).handovers;
    assert.deepEqual([mine.status, mine.decidedByRole, mine.note], ['approved', 'admin', 'Evening shift']);
    assert.equal(ok(await owner.get('/owner/payouts')).summary.riders.find((r: any) => r.riderId === riderId).cashInHand, before - 10000);

    // Declining needs a reason and leaves the cash with the rider.
    const second = ok(await rider.post('/rider/handovers', { amount: 5000 }), 201).handover;
    fails(await owner.post(`/admin/handovers/${second.id}/decide`, { approve: false }), 400);
    ok(await owner.post(`/admin/handovers/${second.id}/decide`, { approve: false, note: 'Only ₹40 received' }));
    assert.equal(await cash(), before - 10000);
    // The rider can take a wrong request back.
    const third = ok(await rider.post('/rider/handovers', { amount: 6000 }), 201).handover;
    ok(await rider.post(`/rider/handovers/${third.id}/cancel`));
    fails(await rider.post(`/rider/handovers/${third.id}/cancel`), 409);
    fails(await admin.post(`/admin/handovers/${third.id}/decide`, { approve: true }), 409);

    // Filters: status, rider and who approved.
    const list = async (query: string) => ok(await admin.get(`/admin/handovers?${query}`));
    const all = await list('');
    assert.equal(all.total, 3);
    assert.deepEqual(
      all.riders.map((r: any) => r.name),
      ['Ravi Jadhav'],
    );
    assert.equal(all.approvers.length, 2);
    assert.equal((await list('status=approved')).amount, 10000);
    assert.deepEqual((await list('status=pending')).pending, { count: 0, amount: 0 });
    const ownerId = all.items.find((h: any) => h.decidedByRole === 'owner').decidedByName;
    const approver = all.approvers.find((a: any) => a.name === ownerId).id;
    assert.deepEqual(
      (await list(`approverId=${approver}`)).items.map((h: any) => h.status),
      ['declined'],
    );
    assert.equal((await list('riderId=999999')).total, 0);
  });
});

test('admins switch a restaurant on, off, active and inactive', async () => {
  const admin = await login('admin');
  const visitor = newClient();
  const bay = ok(await admin.get('/admin/restaurants')).restaurants.find((r: any) => r.slug === 'biryani-bay');
  assert.equal(ok(await admin.patch(`/admin/restaurants/${bay.id}/open`, { isOpen: false })).restaurant.isOpen, false);
  assert.equal(ok(await visitor.get('/restaurants/biryani-bay')).restaurant.isOpen, false);
  ok(await admin.patch(`/admin/restaurants/${bay.id}/status`, { status: 'suspended' }));
  fails(await visitor.get('/restaurants/biryani-bay'), 404);
  ok(await admin.patch(`/admin/restaurants/${bay.id}/status`, { status: 'active' }));
  ok(await admin.patch(`/admin/restaurants/${bay.id}/open`, { isOpen: true }));
  assert.equal(ok(await visitor.get('/restaurants/biryani-bay')).restaurant.isOpen, true);
  fails(await (await login('partner')).patch(`/admin/restaurants/${bay.id}/open`, { isOpen: true }), 403);
});

test('the compass direction is right', () => {
  const from = { lat: 19.3, lng: 73.06 };
  assert.equal(Math.round(bearing(from, { lat: 19.4, lng: 73.06 })), 0);
  assert.equal(Math.round(bearing(from, { lat: 19.2, lng: 73.06 })), 180);
  assert.equal(Math.round(bearing(from, { lat: 19.3, lng: 72.96 })), 270);
});
