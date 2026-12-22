// Restaurants an admin hides from one customer.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { client, fails, ok, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

let ip = 0;
const newClient = () => client(app, `10.9.0.${++ip}`);
const SLUG = 'spice-route-kitchen';

describe('hiding restaurants from a customer', () => {
  test('the customer no longer sees or orders from it; everyone else does', async () => {
    const admin = await newClient().login('admin@demo.com');
    const customer = await newClient().login('customer@demo.com');
    const { user } = ok(await customer.get('/auth/me'));
    const { restaurant } = ok(await customer.get(`/restaurants/${SLUG}`));
    const dish = restaurant.categories[0].items.find((i: any) => i.isAvailable && !i.optionGroups.length);
    const quote = () => customer.post('/me/quote', { restaurantId: restaurant.id, lines: [{ menuItemId: dish.id, quantity: 1 }] });
    ok(await quote());
    ok(await customer.put(`/me/favorites/${restaurant.id}`));
    const path = `/admin/users/${user.id}/hidden-restaurants`;

    assert.deepEqual(ok(await admin.put(path, { restaurantIds: [restaurant.id, restaurant.id, 999999] })).restaurantIds, [restaurant.id]);
    assert.deepEqual(ok(await admin.get(path)).restaurantIds, [restaurant.id]);
    const listed = ok(await admin.get('/admin/users?role=customer')).users.find((u: any) => u.id === user.id);
    assert.equal(listed.hiddenRestaurants, 1);

    const seenBy = async (who: ReturnType<typeof client>) => ok(await who.get('/restaurants')).restaurants.some((r: any) => r.slug === SLUG);
    assert.equal(await seenBy(customer), false);
    assert.equal(await seenBy(newClient()), true, 'visitors still see it');
    assert.equal(await seenBy(admin), true, 'admins still see it');
    const search = ok(await customer.get(`/restaurants?q=${encodeURIComponent(dish.name)}`));
    assert.ok(!search.dishes.some((d: any) => d.restaurantSlug === SLUG));
    fails(await customer.get(`/restaurants/${SLUG}`), 404);
    fails(await customer.get(`/restaurants/${restaurant.id}`), 404);
    fails(await quote(), 404);
    assert.ok(!ok(await customer.get('/me/favorites')).restaurants.some((r: any) => r.slug === SLUG));
    assert.ok(!ok(await customer.get('/suggestions')).suggestion.dishes.some((d: any) => d.restaurantSlug === SLUG));
    ok(await customer.get('/me/meal-alerts/plan'));

    assert.deepEqual(ok(await admin.put(path, { restaurantIds: [] })).restaurantIds, []);
    assert.equal(await seenBy(customer), true);
    ok(await quote());
  });

  test('only admins and owners can change it, and only for customers', async () => {
    const customer = await newClient().login('customer@demo.com');
    const { user } = ok(await customer.get('/auth/me'));
    fails(await customer.put(`/admin/users/${user.id}/hidden-restaurants`, { restaurantIds: [] }), 403);
    fails(await newClient().get(`/admin/users/${user.id}/hidden-restaurants`), 401);
    const admin = await newClient().login('admin@demo.com');
    const [rider] = ok(await admin.get('/admin/users?role=rider')).users;
    fails(await admin.put(`/admin/users/${rider.id}/hidden-restaurants`, { restaurantIds: [] }), 404);
  });
});
