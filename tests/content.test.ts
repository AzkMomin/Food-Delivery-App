// Public search, menus, photo uploads and admin content tools.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { client, fails, ok, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 1, 2, 3, 4]);

describe('browsing', () => {
  test('search, filters and sorting work', async () => {
    const visitor = client(app, '10.4.0.1');
    const all = ok(await visitor.get('/restaurants'));
    assert.equal(all.restaurants.length, 9, 'the pending restaurant is hidden');
    assert.equal(all.restaurants.at(-1).isOpen, false, 'closed places come last');
    assert.ok(all.cuisines.includes('Biryani'));

    const dosa = ok(await visitor.get('/restaurants?q=dosa'));
    assert.deepEqual(dosa.restaurants.map((r: any) => r.slug), ['dosa-junction']);
    assert.ok(dosa.dishes.some((d: any) => d.name === 'Masala Dosa'));
    assert.ok(ok(await visitor.get('/restaurants?veg=1')).restaurants.every((r: any) => r.isPureVeg));
    assert.ok(ok(await visitor.get('/restaurants?cuisine=Pizza')).restaurants.every((r: any) => r.cuisines.includes('Pizza')));
    assert.ok(ok(await visitor.get('/restaurants?fast=1')).restaurants.every((r: any) => r.deliveryMinutes <= 30));
    const cheap = ok(await visitor.get('/restaurants?sort=cost_low')).restaurants.filter((r: any) => r.isOpen);
    assert.deepEqual(cheap.map((r: any) => r.costForTwo), [...cheap.map((r: any) => r.costForTwo)].sort((a, b) => a - b));
    ok(await visitor.get("/restaurants?q=%25_'--"));
    ok(await visitor.get('/restaurants?rating=4'));
    fails(await visitor.get('/restaurants?sort=evil'), 400);
    fails(await visitor.get('/restaurants/konkan-coast'), 404);
    fails(await visitor.get('/restaurants/999999'), 404);
    ok(await visitor.get('/restaurants/1/reviews'));
    assert.ok(ok(await visitor.get('/coupons?restaurantId=1')).coupons.length >= 3);
    fails(await visitor.get('/nothing-here'), 404);
  });

  test('photos: only real images are accepted and they are served back', async () => {
    const partner = await client(app, '10.4.0.2').login('partner@demo.com');
    fails(await client(app).send('POST', '/uploads', PNG, { 'content-type': 'image/png' }), 401);
    fails(await partner.send('POST', '/uploads', new TextEncoder().encode('<svg onload=alert(1)>'), { 'content-type': 'image/png' }), 400);
    const { url } = ok(await partner.send('POST', '/uploads', PNG, { 'content-type': 'image/png' }), 201);
    const served = await app.request(url);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');
    assert.match(served.headers.get('cache-control') ?? '', /immutable/);
    assert.deepEqual(new Uint8Array(await served.arrayBuffer()), PNG);
    fails(await partner.send('POST', '/uploads', new Uint8Array(1_600_000), { 'content-type': 'image/png' }), 413);
  });

  test('partners manage their menu', async () => {
    const partner = await client(app, '10.4.0.3').login('partner@demo.com');
    const { id: categoryId } = ok(await partner.post('/partner/categories', { name: 'Specials' }), 201);
    const dish = {
      categoryId,
      name: 'Chef Special Thali',
      description: 'Everything',
      price: 39900,
      isVeg: true,
      isAvailable: true,
      isBestseller: false,
      imageUrl: '',
      optionGroups: [{ id: 'spice', name: 'Spice level', min: 1, max: 1, choices: [{ id: 'mild', name: 'Mild', price: 0 }] }],
    };
    const { item } = ok(await partner.post('/partner/items', dish), 201);
    ok(await partner.put(`/partner/items/${item.id}`, { ...dish, price: 42900 }));
    ok(await partner.patch(`/partner/items/${item.id}/availability`, { isAvailable: false }));
    fails(await partner.del(`/partner/categories/${categoryId}`), 409);
    ok(await partner.del(`/partner/items/${item.id}`));
    ok(await partner.del(`/partner/categories/${categoryId}`));
    ok(await partner.patch('/partner/restaurant/open', { isOpen: false }));
    ok(await partner.patch('/partner/restaurant/open', { isOpen: true }));
  });

  test('admins add restaurants and coupons and moderate reviews', async () => {
    const admin = await client(app, '10.4.0.4').login('admin@demo.com');
    const restaurant = {
      name: 'Spice Route Kitchen',
      description: '',
      cuisines: ['Thali'],
      phone: '9800000999',
      address: 'Somewhere',
      city: 'Bhiwandi',
      pincode: '421302',
      lat: 19.2941,
      lng: 73.0602,
      imageUrl: '',
      offerText: '',
      costForTwo: 30000,
      deliveryMinutes: 30,
      minOrder: 0,
      isPureVeg: true,
    };
    const created = ok(
      await admin.post('/admin/restaurants', { restaurant, partner: { name: 'Second Owner', email: 'second@owner.com', phone: '9800000998', password: 'password123' } }),
      201,
    ).restaurant;
    assert.notEqual(created.slug, 'spice-route-kitchen', 'slugs stay unique');
    assert.equal(created.partner.email, 'second@owner.com');
    fails(await admin.post(`/admin/restaurants/${created.id}/partner`, { name: 'Third', email: 'third@owner.com', phone: '9800000997', password: 'password123' }), 409);
    ok(await admin.post(`/admin/restaurants/${created.id}/categories`, { name: 'Meals' }), 201);
    ok(await admin.patch(`/admin/restaurants/${created.id}/status`, { status: 'suspended' }));
    fails(await client(app).get(`/restaurants/${created.slug}`), 404);
    ok(await admin.get(`/restaurants/${created.slug}`));

    const coupon = {
      code: 'save10',
      kind: 'percent',
      value: 10,
      description: '10% off',
      minOrder: 0,
      perUserLimit: 1,
      totalLimit: null,
      maxDiscount: null,
      firstOrderOnly: false,
      restaurantId: null,
      startsAt: null,
      endsAt: null,
      isActive: true,
    };
    const saved = ok(await admin.post('/admin/coupons', coupon), 201).coupon;
    assert.equal(saved.code, 'SAVE10');
    fails(await admin.post('/admin/coupons', coupon), 409);
    ok(await admin.put(`/admin/coupons/${saved.id}`, { ...coupon, value: 15 }));
    ok(await admin.del(`/admin/coupons/${saved.id}`));

    const { reviews } = ok(await admin.get('/admin/reviews'));
    ok(await admin.patch(`/admin/reviews/${reviews[0].id}`, { isHidden: true }));
    ok(await admin.patch(`/admin/reviews/${reviews[0].id}`, { isHidden: false }));
  });
});
