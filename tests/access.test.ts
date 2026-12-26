// Who may open what. Sales figures are for owners; partners see only their own.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { client, fails, ok, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
const users: Record<string, Awaited<ReturnType<ReturnType<typeof client>['login']>>> = {};

before(async () => {
  ({ db, app } = await startTestApp());
  const emails = {
    customer: 'customer@demo.com',
    restaurant: 'partner@demo.com',
    rider: 'rider@demo.com',
    admin: 'admin@demo.com',
    owner: 'owner@demo.com',
  };
  let ip = 0;
  for (const [role, email] of Object.entries(emails)) {
    const person = client(app, `10.3.0.${++ip}`);
    users[role] = await (role === 'rider' ? person.asApp('rider') : person).login(email); // riders use the Rider app
  }
});
after(() => db.close());

const AREAS: [path: string, allowed: string[]][] = [
  ['/me/orders', ['customer']],
  ['/me/addresses', ['customer']],
  ['/partner/restaurant', ['restaurant']],
  ['/partner/menu', ['restaurant']],
  ['/partner/orders', ['restaurant']],
  ['/partner/sales', ['restaurant']],
  ['/rider/me', ['rider']],
  ['/rider/orders/available', ['rider']],
  ['/rider/earnings', ['rider']],
  ['/admin/overview', ['admin', 'owner']],
  ['/admin/orders', ['admin', 'owner']],
  ['/admin/orders/1001', ['admin', 'owner']],
  ['/admin/restaurants', ['admin', 'owner']],
  ['/admin/restaurants/1/menu', ['admin', 'owner']],
  ['/admin/users?role=rider', ['admin', 'owner']],
  ['/admin/coupons', ['admin', 'owner']],
  ['/admin/reviews', ['admin', 'owner']],
  ['/owner/sales', ['owner']],
  ['/owner/sales.csv', ['owner']],
  ['/owner/payouts', ['owner']],
  ['/owner/staff', ['owner']],
  ['/owner/settings', ['owner']],
];

describe('access control', () => {
  test('every area opens only for its roles', async () => {
    const visitor = client(app, '10.3.1.1');
    for (const [path, allowed] of AREAS) {
      assert.equal((await visitor.get(path)).status, 401, `visitor ${path}`);
      for (const [role, user] of Object.entries(users)) {
        const { status } = await user.get(path);
        assert.equal(status, allowed.includes(role) ? 200 : 403, `${role} ${path}`);
      }
    }
  });

  test('changing actions are protected too', async () => {
    const attempts: [string, string, unknown][] = [
      ['PUT', '/owner/settings', {}],
      ['POST', '/owner/staff', {}],
      ['POST', '/owner/ledger', {}],
      ['POST', '/admin/users', {}],
      ['PATCH', '/admin/users/1/status', { status: 'disabled' }],
      ['POST', '/admin/coupons', {}],
      ['POST', '/admin/orders/1001/status', { status: 'delivered' }],
    ];
    for (const [method, path, body] of attempts) {
      for (const role of ['customer', 'restaurant', 'rider']) {
        assert.equal((await users[role]!.send(method, path, body)).status, 403, `${role} ${method} ${path}`);
      }
      if (path.startsWith('/owner')) assert.equal((await users.admin!.send(method, path, body)).status, 403, `admin ${method} ${path}`);
    }
  });

  test('admins get no money totals; owners do', async () => {
    const adminList = ok(await users.admin!.get('/admin/orders?status=all'));
    assert.ok(adminList.total > 20);
    assert.ok(adminList.items.every((o: any) => o.total === null));
    assert.ok(!JSON.stringify(ok(await users.admin!.get('/admin/overview'))).match(/sales|revenue|total|commission/i));
    assert.ok(ok(await users.admin!.get('/admin/restaurants')).restaurants.every((r: any) => r.commissionPercent === undefined));

    const ownerList = ok(await users.owner!.get('/admin/orders?status=all'));
    assert.ok(ownerList.items.every((o: any) => o.total > 0));
    const report = ok(await users.owner!.get('/owner/sales')).report;
    assert.equal(report.daily.length, 30);
    assert.ok(report.totals.delivered > 20);
    assert.equal(report.totals.grossValue, report.daily.reduce((s: number, d: any) => s + d.grossValue, 0));
    assert.equal(
      report.totals.netRevenue,
      report.totals.commission + report.totals.deliveryFees + report.totals.platformFees - report.totals.discounts - report.totals.riderPayouts,
    );
    const csv = await users.owner!.get('/owner/sales.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
    assert.ok(csv.data.startsWith('order_no,placed,restaurant'));
  });

  test('admins cannot change commission or staff accounts', async () => {
    const { restaurants } = ok(await users.owner!.get('/admin/restaurants'));
    const spice = restaurants.find((r: any) => r.slug === 'spice-route-kitchen');
    const form = {
      name: spice.name,
      description: spice.description,
      cuisines: spice.cuisines,
      phone: spice.phone,
      address: spice.address,
      city: spice.city,
      pincode: spice.pincode,
      lat: spice.lat,
      lng: spice.lng,
      imageUrl: '',
      offerText: spice.offerText,
      costForTwo: spice.costForTwo,
      deliveryMinutes: spice.deliveryMinutes,
      minOrder: spice.minOrder,
      isPureVeg: spice.isPureVeg,
    };
    ok(await users.owner!.put(`/admin/restaurants/${spice.id}`, { restaurant: form, commissionPercent: 15 }));
    ok(await users.admin!.put(`/admin/restaurants/${spice.id}`, { restaurant: form, commissionPercent: 0 }));
    const updated = ok(await users.owner!.get(`/admin/restaurants/${spice.id}`)).restaurant;
    assert.equal(updated.commissionPercent, 15);

    const { staff } = ok(await users.owner!.get('/owner/staff'));
    const ownerAccount = staff.find((s: any) => s.role === 'owner');
    fails(await users.admin!.patch(`/admin/users/${ownerAccount.id}/status`, { status: 'disabled' }), 403);
    fails(await users.admin!.post(`/admin/users/${ownerAccount.id}/password`, { password: 'hacked-password' }), 403);
    fails(await users.owner!.patch(`/owner/staff/${ownerAccount.id}/status`, { status: 'disabled' }), 409);
  });

  test('partners and customers only reach their own data', async () => {
    const other = await client(app, '10.3.2.1').login('partner2@demo.com');
    const mine = ok(await users.restaurant!.get('/partner/orders?scope=history')).items[0];
    fails(await other.get(`/partner/orders/${mine.id}`), 404);
    fails(await other.post(`/partner/orders/${mine.id}/status`, { status: 'cancelled', reason: 'x' }), 404);
    const menu = ok(await users.restaurant!.get('/partner/menu'));
    const item = menu.categories[0].items[0];
    fails(await other.del(`/partner/items/${item.id}`), 404);
    fails(await other.patch(`/partner/items/${item.id}/availability`, { isAvailable: false }), 404);

    const rahul = await client(app, '10.3.2.2').login('rahul@demo.com');
    const priyaOrder = ok(await users.customer!.get('/me/orders')).items[0];
    fails(await rahul.get(`/me/orders/${priyaOrder.id}`), 404);
    fails(await rahul.post(`/me/orders/${priyaOrder.id}/review`, { rating: 1 }), 404);
    const address = ok(await users.customer!.get('/me/addresses')).addresses[0];
    fails(await rahul.del(`/me/addresses/${address.id}`), 404);

    const report = ok(await users.restaurant!.get('/partner/sales')).report;
    const whole = ok(await users.owner!.get('/owner/sales')).report;
    assert.ok(report.totals.itemSales < whole.totals.itemSales);
    assert.ok(!('netRevenue' in report.totals));
  });

  test('payouts cannot exceed what is owed', async () => {
    const { summary } = ok(await users.owner!.get('/owner/payouts'));
    const row = summary.restaurants.find((r: any) => r.outstanding > 0);
    fails(await users.owner!.post('/owner/ledger', { type: 'restaurant_payout', partyId: row.restaurantId, amount: row.outstanding + 1 }), 400);
    ok(await users.owner!.post('/owner/ledger', { type: 'restaurant_payout', partyId: row.restaurantId, amount: row.outstanding, note: 'UPI ref 1' }), 201);
    const after = ok(await users.owner!.get('/owner/payouts'));
    assert.equal(after.summary.restaurants.find((r: any) => r.restaurantId === row.restaurantId).outstanding, 0);
    assert.equal(after.entries[0].note, 'UPI ref 1');
  });

  test('owner settings are validated and applied', async () => {
    const { settings } = ok(await users.owner!.get('/owner/settings'));
    fails(await users.owner!.put('/owner/settings', { ...settings, defaultCommissionPercent: 500 }), 400);
    ok(await users.owner!.put('/owner/settings', { ...settings, appName: 'My Food Co', acceptingOrders: false }));
    const config = ok(await client(app).get('/config'));
    assert.equal(config.settings.appName, 'My Food Co');
    assert.equal(config.settings.defaultCommissionPercent, undefined, 'private settings stay private');
    ok(await users.owner!.put('/owner/settings', settings));
  });

  test('disabling an account signs it out and frees its orders', async () => {
    const imran = await client(app, '10.3.3.1').asApp('rider').login('rider2@demo.com');
    const before = ok(await imran.get('/rider/orders/active')).orders;
    assert.equal(before.length, 1);
    const { users: riders } = ok(await users.admin!.get('/admin/users?role=rider&q=imran'));
    ok(await users.admin!.patch(`/admin/users/${riders[0].id}/status`, { status: 'disabled' }));
    fails(await imran.get('/rider/orders/active'), 401);
    fails(await client(app, '10.3.3.2').asApp('rider').post('/auth/login', { email: 'rider2@demo.com', password: 'demo1234' }), 403);
    const order = ok(await users.admin!.get(`/admin/orders/${before[0].id}`)).order;
    assert.equal(order.rider, null);
  });
});
