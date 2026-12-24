// Order numbers, sizes, points for friends, cash orders without codes, and the live rider list.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { createPgliteDb } from '../server/db/pglite.ts';
import type { Db } from '../server/db/types.ts';
import { changeSettings, client, fails, newPhone, ok, otpLogin, signUpCustomer, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

let ips = 0;
const newClient = () => client(app, `10.7.0.${++ips}`);
const HERE = { lat: 19.2965, lng: 73.0747 };
let requests = 0;

async function customerWithAddress(extra: Record<string, unknown> = {}) {
  const customer = newClient();
  await signUpCustomer(db, customer, extra);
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
  return { customer, addressId: address.id as number };
}

async function placeOrder(who: Awaited<ReturnType<typeof customerWithAddress>>, usePoints = false) {
  const { restaurant } = ok(await newClient().get('/restaurants/spice-route-kitchen'));
  const dal = restaurant.categories.flatMap((c: any) => c.items).find((i: any) => i.name === 'Dal Makhani');
  const cart = { restaurantId: restaurant.id, lines: [{ menuItemId: dal.id, quantity: 1 }], addressId: who.addressId, usePoints };
  const { quote } = ok(await who.customer.post('/me/quote', cart));
  const { order } = ok(
    await who.customer.post('/me/orders', { ...cart, paymentMethod: 'cod', clientRequestId: `updates-${++requests}`, expectedTotal: quote.total }),
    201,
  );
  return { order, quote };
}

/** Restaurant accepts, admin assigns, rider picks up and delivers: a cash order, so no codes. */
async function deliver(orderId: number) {
  const partner = await newClient().login('partner@demo.com');
  const rider = await newClient().asApp('rider').login('rider@demo.com');
  const admin = await newClient().login('admin@demo.com');
  ok(await rider.post('/rider/location', HERE));
  ok(await partner.post(`/partner/orders/${orderId}/status`, { status: 'accepted' }));
  const ravi = ok(await admin.get(`/admin/orders/${orderId}/riders`)).riders.find((r: any) => r.name === 'Ravi Jadhav');
  ok(await admin.post(`/admin/orders/${orderId}/assign`, { riderId: ravi.id }));
  ok(await partner.post(`/partner/orders/${orderId}/status`, { status: 'ready' }));
  ok(await rider.post(`/rider/orders/${orderId}/pickup`));
  return ok(await rider.post(`/rider/orders/${orderId}/deliver`)).order;
}

describe('order numbers', () => {
  test('date-time-number, counting up through the day, and never shared', async () => {
    const who = await customerWithAddress();
    const first = (await placeOrder(who)).order;
    const second = (await placeOrder(who)).order;
    assert.match(first.orderNo, /^\d{6}-\d{6}-\d+$/);
    const [when] = await db.query<{ text: string }>(
      "SELECT to_char(placed_at AT TIME ZONE 'Asia/Kolkata', 'DDMMYY-HH24MISS') AS text FROM orders WHERE id = $1",
      [first.id],
    );
    assert.ok(first.orderNo.startsWith(`${when!.text}-`), first.orderNo);
    const n = (order: any) => Number(order.orderNo.split('-')[2]);
    if (first.orderNo.slice(0, 6) === second.orderNo.slice(0, 6)) assert.equal(n(second), n(first) + 1);
    const [same] = await db.query<{ count: number }>('SELECT (COUNT(*) - COUNT(DISTINCT order_no))::int AS count FROM orders');
    assert.equal(same!.count, 0);

    const admin = await newClient().login('admin@demo.com');
    const found = ok(await admin.get(`/admin/orders?status=all&q=${encodeURIComponent(`#${first.orderNo}`)}`));
    assert.deepEqual(
      found.items.map((o: any) => o.id),
      [first.id],
    );
  });

  test('starts again at 1 every day, at midnight in India', async () => {
    const [row] = await db.query<{ id: number }>('SELECT id FROM orders ORDER BY id LIMIT 1');
    const copy = async (placedAt: string) => {
      const [made] = await db.query<{ order_no: string }>(
        `INSERT INTO orders (client_request_id, customer_id, restaurant_id, subtotal, total, address, delivery_otp, placed_at)
         SELECT $2, customer_id, restaurant_id, subtotal, total, address, delivery_otp, $3::timestamptz FROM orders WHERE id = $1 RETURNING order_no`,
        [row!.id, `day-${placedAt}`, placedAt],
      );
      return made!.order_no;
    };
    assert.equal(await copy('2031-03-05T23:59:58+05:30'), '050331-235958-1');
    assert.equal(await copy('2031-03-05T23:59:59+05:30'), '050331-235959-2');
    assert.equal(await copy('2031-03-06T00:00:01+05:30'), '060331-000001-1');
    await db.query("DELETE FROM orders WHERE placed_at > '2031-01-01'");
  });
});

describe('sizes', () => {
  test('full prices typed as extras are corrected; real extras stay', async () => {
    const old = await createPgliteDb();
    const dir = new URL('../netlify/database/migrations/', import.meta.url);
    const files = (await readdir(dir)).sort();
    const last = files.indexOf('20261224000000_order_numbers_points_sizes.sql');
    for (const file of files.slice(0, last)) await old.exec(await readFile(new URL(file, dir), 'utf8'));
    await old.exec(
      "INSERT INTO restaurants (name, slug) VALUES ('Alamdar', 'alamdar'); INSERT INTO menu_categories (restaurant_id, name) VALUES (1, 'noodles')",
    );
    const add = (name: string, price: number, groups: unknown) =>
      old.query('INSERT INTO menu_items (restaurant_id, category_id, name, price, option_groups) VALUES (1, 1, $1, $2, $3::jsonb)', [
        name,
        price,
        JSON.stringify(groups),
      ]);
    const group = (name: string, prices: number[], min = 1, max = 1) => ({
      id: name,
      name,
      min,
      max,
      choices: prices.map((price, i) => ({ id: `c${i}`, name: `c${i}`, price })),
    });
    await add('Hong Kong noodles', 15000, [group('half', [15000, 25000]), group('extras', [2000, 3000], 0, 2)]);
    await add('Butter chicken', 34900, [group('Size', [0, 15000])]);
    await add('Thali', 20000, [group('Bread', [0, 1000])]);
    await add('Lassi', 5000, []);
    await old.exec(await readFile(new URL(files[last]!, dir), 'utf8'));
    const rows = await old.query<{ price: number; option_groups: any[] }>('SELECT price, option_groups FROM menu_items ORDER BY id');
    const prices = (row: any, g = 0) => row.option_groups[g].choices.map((c: any) => c.price);
    assert.equal(rows[0]!.price, 15000);
    assert.deepEqual(prices(rows[0]), [0, 10000], 'regular 150, large 250');
    assert.equal(rows[0]!.option_groups[0].isSize, true);
    assert.deepEqual(prices(rows[0], 1), [2000, 3000], 'add-ons are not touched');
    assert.deepEqual([rows[1]!.price, prices(rows[1]), rows[1]!.option_groups[0].isSize], [34900, [0, 15000], true]);
    assert.deepEqual([rows[2]!.price, prices(rows[2]), rows[2]!.option_groups[0].isSize], [20000, [0, 1000], undefined]);
    assert.equal(rows[3]!.price, 5000);
    await old.close();
  });
});

describe('cash orders', () => {
  test('need no pickup or delivery code, and nobody is shown one', async () => {
    const who = await customerWithAddress();
    const { order } = await placeOrder(who);
    assert.equal(order.needsCodes, false);
    const done = await deliver(order.id);
    assert.equal(done.status, 'delivered');
    assert.equal(done.riderCode, null);
    const admin = await newClient().login('admin@demo.com');
    const seen = ok(await admin.get(`/admin/orders/${order.id}`)).order;
    assert.deepEqual([seen.deliveryOtp, seen.pickupCode, seen.riderCode], [null, null, null]);
    assert.deepEqual([seen.pickupMethod, seen.deliveryMethod], ['button', 'button']);
  });

  test('an order paid online still needs the codes', async () => {
    const who = await customerWithAddress();
    const { order } = await placeOrder(who);
    await db.query("UPDATE orders SET payment_method = 'online' WHERE id = $1", [order.id]);
    const rider = await newClient().asApp('rider').login('rider@demo.com');
    const partner = await newClient().login('partner@demo.com');
    const admin = await newClient().login('admin@demo.com');
    ok(await rider.post('/rider/location', HERE));
    ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'accepted' }));
    const ravi = ok(await admin.get(`/admin/orders/${order.id}/riders`)).riders.find((r: any) => r.name === 'Ravi Jadhav');
    ok(await admin.post(`/admin/orders/${order.id}/assign`, { riderId: ravi.id }));
    fails(await rider.post(`/rider/orders/${order.id}/pickup`), 400);
    fails(await partner.post(`/partner/orders/${order.id}/handover`), 400);
    const code = ok(await partner.get(`/partner/orders/${order.id}`)).order.pickupCode;
    ok(await rider.post(`/rider/orders/${order.id}/pickup`, { code }));
    fails(await rider.post(`/rider/orders/${order.id}/deliver`), 400);
    ok(await admin.post(`/admin/orders/${order.id}/status`, { status: 'delivered', reason: 'test over' }));
  });

  test('a customer cannot finish a cash order, and another rider cannot touch it', async () => {
    const who = await customerWithAddress();
    const { order } = await placeOrder(who);
    const other = await newClient().asApp('rider').login('rider2@demo.com');
    ok(await other.post('/rider/location', HERE));
    fails(await other.post(`/rider/orders/${order.id}/pickup`), 404);
    fails(await who.customer.post(`/me/orders/${order.id}/confirm-delivery`, { code: '1234' }), 409);
    ok(await who.customer.post(`/me/orders/${order.id}/cancel`));
  });
});

describe('points for friends', () => {
  test('both get points once, after the first delivered order; points pay for food', async () => {
    const asha = await customerWithAddress();
    const mine = ok(await asha.customer.get('/me/rewards')).rewards;
    assert.match(mine.code, /^[A-Z2-9]{6}$/);
    assert.equal(ok(await asha.customer.get('/me/rewards')).rewards.code, mine.code, 'the code stays the same');
    fails(await asha.customer.post('/me/rewards/code', { code: mine.code }), 400);

    const friend = await customerWithAddress({ friendCode: mine.code.toLowerCase() });
    const balance = async (who: typeof asha) => ok(await who.customer.get('/me/rewards')).rewards.balance;
    const first = await placeOrder(friend);
    assert.deepEqual([await balance(asha), await balance(friend)], [0, 0], 'nothing until the food arrives');
    await deliver(first.order.id);
    assert.deepEqual([await balance(asha), await balance(friend)], [50, 25]);
    await deliver((await placeOrder(friend)).order.id);
    assert.deepEqual([await balance(asha), await balance(friend)], [50, 25], 'only the first order counts');

    // Dal Makhani ₹229: 50 points take ₹50 off the food, and tax is on what is left.
    const { order, quote } = await placeOrder(asha, true);
    assert.deepEqual([quote.pointsUsed, quote.discount, quote.pointsBalance], [50, 5000, 50]);
    assert.equal(quote.total, 22900 - 5000 + 3900 + 500 + 895 + 792);
    assert.equal(order.bill.pointsUsed, 50);
    assert.equal(await balance(asha), 0);
    assert.equal(
      ok(
        await asha.customer.post('/me/quote', {
          restaurantId: order.restaurant.id,
          lines: [{ menuItemId: order.items[0].menuItemId, quantity: 1 }],
          usePoints: true,
        }),
      ).quote.pointsUsed,
      0,
    );
    // The restaurant is paid for the full price: points are the platform's cost.
    const partner = await newClient().login('partner@demo.com');
    assert.equal(ok(await partner.get(`/partner/orders/${order.id}`)).order.bill.total, 22900);
    ok(await asha.customer.post(`/me/orders/${order.id}/cancel`));
    ok(await asha.customer.post(`/me/orders/${order.id}/cancel`));
    assert.equal(await balance(asha), 50, 'a cancelled order gives the points back, once');

    const admin = await newClient().login('admin@demo.com');
    const [row] = await db.query<{ customer_id: number }>('SELECT customer_id FROM orders WHERE id = $1', [first.order.id]);
    const detail = ok(await admin.get(`/admin/customers/${row!.customer_id}`)).customer;
    assert.equal(detail.rewards.balance, 25);
    assert.equal(detail.referredBy, 'New Customer');
  });

  test('a code works once, before the first order, and a wrong code is explained', async () => {
    const a = await customerWithAddress();
    const b = await customerWithAddress();
    const codeOf = async (who: typeof a) => ok(await who.customer.get('/me/rewards')).rewards.code as string;
    fails(await b.customer.post('/me/rewards/code', { code: 'NOPE22' }), 400);
    ok(await b.customer.post('/me/rewards/code', { code: await codeOf(a) }));
    fails(await b.customer.post('/me/rewards/code', { code: await codeOf(a) }), 409);
    fails(await a.customer.post('/me/rewards/code', { code: await codeOf(b) }), 409); // no swapping codes
    const late = await customerWithAddress();
    await placeOrder(late);
    fails(await late.customer.post('/me/rewards/code', { code: await codeOf(a) }), 409);

    const newcomer = newClient();
    const { ticket } = await otpLogin(db, newcomer, 'customer', newPhone());
    const error = fails(await newcomer.post('/auth/register', { ticket, name: 'New', diet: ['veg'], tastes: [], friendCode: 'NOPE22' }), 400);
    assert.equal(error.details[0].field, 'friendCode');
    ok(await newcomer.post('/auth/register', { ticket, name: 'New', diet: ['veg'], tastes: [] }), 201);
  });

  test('two orders sent together cannot spend the same points', async () => {
    const who = await customerWithAddress();
    const { order } = await placeOrder(who);
    await db.query("INSERT INTO points_entries (user_id, points, kind, order_id) SELECT customer_id, 40, 'referred', id FROM orders WHERE id = $1", [
      order.id,
    ]);
    const cart = {
      restaurantId: order.restaurant.id,
      lines: [{ menuItemId: order.items[0].menuItemId, quantity: 1 }],
      addressId: who.addressId,
      usePoints: true,
    };
    const { quote } = ok(await who.customer.post('/me/quote', cart));
    const send = (id: string) => who.customer.post('/me/orders', { ...cart, paymentMethod: 'cod', clientRequestId: id, expectedTotal: quote.total });
    const results = await Promise.all([send('points-race-1'), send('points-race-2')]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(ok(await who.customer.get('/me/rewards')).rewards.balance, 0);
  });

  test('the owner can turn it off', async () => {
    const restore = await changeSettings(app, { referrerPoints: 0, friendPoints: 0 });
    const a = await customerWithAddress();
    const { code } = ok(await a.customer.get('/me/rewards')).rewards;
    const b = await customerWithAddress({ friendCode: code });
    await deliver((await placeOrder(b)).order.id);
    assert.equal(ok(await a.customer.get('/me/rewards')).rewards.balance, 0);
    await restore();
  });
});

describe('admins', () => {
  test('add a customer with only a name and phone number, who then logs in with an OTP', async () => {
    const admin = await newClient().login('admin@demo.com');
    const phone = newPhone();
    ok(await admin.post('/admin/users', { role: 'customer', name: 'Added By Admin', phone: `+91 ${phone}` }), 201);
    fails(await admin.post('/admin/users', { role: 'customer', name: 'Again', phone }), 409, 'phone_taken');
    const them = newClient();
    const result = await otpLogin(db, them, 'customer', phone);
    assert.equal(result.isNew, false);
    assert.equal(result.user.name, 'Added By Admin');
  });

  test('see every rider: orders now, delivered today, phone and last location, offline too', async () => {
    const admin = await newClient().login('admin@demo.com');
    await db.query("UPDATE rider_profiles SET is_online = false WHERE user_id = (SELECT id FROM users WHERE email = 'rider2@demo.com')");
    const { board } = ok(await admin.get('/admin/live'));
    const ravi = board.riders.find((r: any) => r.name === 'Ravi Jadhav');
    assert.ok(ravi.deliveredToday >= 1 && ravi.phone && ravi.lat && ravi.locationUpdatedAt);
    assert.ok(board.riders.some((r: any) => r.status === 'offline'));
    assert.ok(board.orders.every((o: any) => /^\d{6}-\d{6}-\d+$/.test(o.orderNo)));
  });
});

test("a rider's phone learns about new and ready orders with every location it sends", async () => {
  const who = await customerWithAddress();
  const { order } = await placeOrder(who);
  const partner = await newClient().login('partner@demo.com');
  const admin = await newClient().login('admin@demo.com');
  const rider = await newClient().asApp('rider').login('rider@demo.com');
  const ping = async () => ok(await rider.post('/rider/location', HERE)).orders.find((o: any) => o.id === order.id);
  assert.equal(await ping(), undefined);
  ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'accepted' }));
  const ravi = ok(await admin.get(`/admin/orders/${order.id}/riders`)).riders.find((r: any) => r.name === 'Ravi Jadhav');
  ok(await admin.post(`/admin/orders/${order.id}/assign`, { riderId: ravi.id }));
  assert.deepEqual(await ping(), { id: order.id, orderNo: order.orderNo, status: 'accepted', restaurantName: order.restaurant.name });
  ok(await partner.post(`/partner/orders/${order.id}/status`, { status: 'ready' }));
  assert.equal((await ping()).status, 'ready');
});
