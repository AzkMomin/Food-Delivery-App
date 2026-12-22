// What customers like, meal-time suggestions, the delivery area and clearing test data.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import webpush from 'web-push';
import { hashPassword } from '../server/lib/password.ts';
import { readEnv, vapidKeysFrom } from '../server/env.ts';
import { removeDemoData, seedDemoData } from '../server/seed/demo.ts';
import { sendMealAlerts } from '../server/services/mealAlerts.ts';
import { mealAt, notificationFor, suggestDishes, type ItemRow } from '../server/services/suggestions.ts';
import { changeSettings, client, fails, ok, signUpCustomer, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

let ip = 0;
const newClient = () => client(app, `10.7.0.${++ip}`);

/** A customer without saved preferences, like accounts from before the questions existed. */
async function newCustomer(_tag: string) {
  const customer = newClient();
  const { id } = await signUpCustomer(db, customer, { name: 'Arham Momin' });
  await db.query('DELETE FROM customer_preferences WHERE user_id = $1', [id]);
  return customer;
}

const IST = 'Asia/Kolkata';
const at = (time: string) => new Date(`2026-12-17T${time}:00+05:30`);

describe('meal times', () => {
  test('the meal is picked by the time of day in India', () => {
    assert.deepEqual([mealAt(at('08:15'), IST).meal.id, mealAt(at('08:15'), IST).now], ['breakfast', true]);
    assert.deepEqual([mealAt(at('13:00'), IST).meal.id, mealAt(at('13:00'), IST).now], ['lunch', true]);
    assert.deepEqual([mealAt(at('11:30'), IST).meal.id, mealAt(at('11:30'), IST).now], ['lunch', false]);
    assert.deepEqual([mealAt(at('15:30'), IST).meal.id, mealAt(at('15:30'), IST).now], ['snacks', false]);
    assert.equal(mealAt(at('20:00'), IST).meal.id, 'dinner');
    assert.equal(mealAt(at('23:30'), IST).meal.id, 'latenight');
    assert.equal(mealAt(at('02:00'), IST).meal.id, 'latenight');
  });

  const dish = (name: string, extra: Partial<ItemRow> = {}): ItemRow => ({
    id: Math.floor(Math.random() * 1e6),
    name,
    description: '',
    price: 19900,
    is_veg: true,
    is_bestseller: false,
    image_url: '',
    spice: '',
    category: 'Mains',
    restaurant_id: Math.floor(Math.random() * 1e6),
    slug: 'kitchen',
    restaurant_name: 'Kitchen',
    cuisines: ['North Indian'],
    rating_avg: 4,
    ...extra,
  });
  const lunch = mealAt(at('13:00'), IST).meal;

  test('lunch suggests a thali; veg-only customers never see non-veg', () => {
    const rows = [dish('Veg Thali'), dish('Chicken Biryani', { is_veg: false }), dish('Chocolate Brownie', { category: 'Desserts' })];
    const anyone = suggestDishes(rows, lunch, null);
    assert.equal(anyone[0]!.name.includes('Brownie'), false, 'a dessert is not a lunch pick');
    const veg = suggestDishes(rows, lunch, {
      diet: ['veg'],
      tastes: [],
      mealAlerts: [],
    });
    assert.ok(veg.every((d) => d.isVeg));
    assert.equal(veg[0]!.name, 'Veg Thali');
  });

  test("spice-lovers get spicy dishes; mild eaters don't", () => {
    const rows = [dish('Kolhapuri Chicken Thali', { is_veg: false }), dish('Paneer Korma Thali'), dish('Dal Rice Meal', { spice: 'hot' })];
    const hot = suggestDishes(rows, lunch, {
      diet: ['veg', 'nonveg'],
      tastes: ['hot'],
      mealAlerts: [],
    });
    assert.match(hot[0]!.name, /Kolhapuri|Dal Rice/);
    assert.equal(hot[0]!.reason, 'Hot & spicy, the way you like it');
    const mild = suggestDishes(rows, lunch, {
      diet: ['veg', 'nonveg'],
      tastes: ['mild'],
      mealAlerts: [],
    });
    assert.equal(mild[0]!.name, 'Paneer Korma Thali');
    assert.equal(mild.at(-1)!.name.includes('Paneer'), false);
  });

  test('a notification names the dish, the restaurant and the price, and opens the dish', () => {
    const rows = [
      dish('Special Veg Thali', {
        slug: 'spice-route-kitchen',
        restaurant_name: 'Spice Route Kitchen',
        price: 24900,
      }),
    ];
    const message = notificationFor(
      {
        meal: 'lunch',
        now: true,
        title: '',
        subtitle: '',
        dishes: suggestDishes(rows, lunch, null),
      },
      'Arham Momin',
    )!;
    assert.equal(message.title, '🍛 Lunch time, Arham!');
    assert.match(message.body, /^Special Veg Thali from Spice Route Kitchen, ₹249\./);
    assert.match(message.url, /^\/r\/spice-route-kitchen\?item=\d+$/);
    assert.equal(message.image, '/notify/thali.jpg');
  });
});

describe('customer preferences', () => {
  test('asked after sign-up and saved', async () => {
    const customer = await newCustomer('likes@test.com');
    assert.equal(ok(await customer.get('/me/preferences')).preferences, null);
    fails(await customer.put('/me/preferences', { diet: [], tastes: ['hot'] }), 400, 'validation_failed');
    fails(
      await customer.put('/me/preferences', {
        diet: ['veg'],
        tastes: ['salty'],
      }),
      400,
      'validation_failed',
    );
    const saved = ok(
      await customer.put('/me/preferences', {
        diet: ['veg'],
        tastes: ['hot', 'tangy'],
        mealAlerts: ['lunch', 'dinner'],
      }),
    ).preferences;
    assert.deepEqual(saved, {
      diet: ['veg'],
      tastes: ['hot', 'tangy'],
      mealAlerts: ['lunch', 'dinner'],
    });
    fails(await newClient().get('/me/preferences'), 401);
  });

  test('suggestions on the home page follow them', async () => {
    const guest = ok(await newClient().get('/suggestions'));
    assert.equal(guest.personal, false);
    assert.ok(guest.suggestion.dishes.length > 0);

    const customer = await newCustomer('vegonly@test.com');
    ok(
      await customer.put('/me/preferences', {
        diet: ['veg'],
        tastes: ['creamy'],
      }),
    );
    const mine = ok(await customer.get('/suggestions'));
    assert.equal(mine.personal, true);
    assert.match(mine.suggestion.title, /Arham/);
    assert.ok(
      mine.suggestion.dishes.every((d: any) => d.isVeg),
      'veg only',
    );
  });

  test('the phone apps get a week of meal-time notifications to schedule', async () => {
    const customer = await newCustomer('plan@test.com');
    ok(
      await customer.put('/me/preferences', {
        diet: ['veg', 'nonveg'],
        tastes: [],
        mealAlerts: ['lunch'],
      }),
    );
    const { plan } = ok(await customer.get('/me/meal-alerts/plan'));
    assert.ok(plan.length >= 6 && plan.length <= 7, `one lunch a day: ${plan.length}`);
    for (const item of plan) {
      assert.ok(Date.parse(item.at) > Date.now());
      assert.equal(
        new Date(item.at).toLocaleTimeString('en-GB', {
          timeZone: IST,
          hour: '2-digit',
          minute: '2-digit',
        }),
        '12:30',
      );
      assert.match(item.title, /Lunch/);
    }
  });

  test('browsers can sign up for notifications; without server keys nothing is sent', async () => {
    const customer = await newCustomer('push@test.com');
    const sub = {
      endpoint: 'https://push.example.com/abc',
      keys: { p256dh: 'BOrandomkeyvalue123', auth: 'authsecret' },
    };
    ok(await customer.post('/me/push', sub));
    ok(await customer.post('/me/push', sub)); // the same browser again is fine
    const test = ok(await customer.post('/me/push/test'));
    assert.equal(test.sent, 0);
    assert.ok(test.message.title);
    fails(await customer.del('/me/push'), 400);
    ok(await customer.send('DELETE', '/me/push', { endpoint: sub.endpoint }));
    assert.deepEqual(
      await sendMealAlerts(
        db,
        {
          jwtSecret: 'x',
          isProduction: false,
          bootstrapOwner: null,
          demoAccounts: null,
        },
        at('12:10'),
      ),
      {
        meal: null,
        people: 0,
        sent: 0,
      },
    );
  });
});

describe('delivery area', () => {
  test('restaurants outside the area are refused; 0 km means anywhere', async () => {
    const admin = await newClient().login('admin@demo.com');
    const restaurant = {
      name: 'Far Away Dhaba',
      description: '',
      cuisines: ['Thali'],
      phone: '9800000777',
      address: 'Highway',
      city: 'Nashik',
      pincode: '422001',
      lat: 19.9975,
      lng: 73.7898,
      imageUrl: '',
      offerText: '',
      costForTwo: 30000,
      deliveryMinutes: 30,
      minOrder: 0,
      isPureVeg: false,
    };
    const refused = fails(await admin.post('/admin/restaurants', { restaurant }), 400, 'validation_failed');
    assert.match(refused.message, /only in Bhiwandi/);
    const restore = await changeSettings(app, { serviceAreaKm: 0 }, '10.7.9.1');
    ok(await admin.post('/admin/restaurants', { restaurant }), 201);
    await restore();
    const config = ok(await newClient().get('/config'));
    assert.equal(config.settings.serviceAreaName, 'Bhiwandi');
    assert.equal(config.settings.serviceAreaKm, 6);
  });
});

describe('going live', () => {
  test('the demo clean-up removes demo data and keeps real accounts', async () => {
    const real = await newCustomer('real');
    await db.query("UPDATE users SET email = 'real.person@gmail.com' WHERE name = 'Arham Momin' AND id = (SELECT MAX(id) FROM users)");
    ok(await real.get('/me/orders'));
    const sql = await readFile(new URL('../netlify/database/migrations/20261218000001_remove_demo_data.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    const [left] = await db.query<{
      demo: number;
      real: number;
      restaurants: number;
      coupons: number;
    }>(
      `SELECT (SELECT COUNT(*) FROM users WHERE email LIKE '%@demo.com')::int AS demo,
         (SELECT COUNT(*) FROM users WHERE email = 'real.person@gmail.com')::int AS real,
         (SELECT COUNT(*) FROM restaurants WHERE slug = 'spice-route-kitchen')::int AS restaurants,
         (SELECT COUNT(*) FROM coupons)::int AS coupons`,
    );
    assert.deepEqual(left, { demo: 0, real: 1, restaurants: 0, coupons: 0 });
    // A real owner still works; the next test makes one.
  });

  test('with demo mode off, the server removes demo data at start and keeps real accounts', async () => {
    assert.equal(await seedDemoData(db, { besideRealData: true }), true);
    const count = async () =>
      (
        await db.query<{ demo: number; real: number }>(
          `SELECT (SELECT COUNT(*) FROM users WHERE email LIKE '%@demo.com')::int AS demo,
             (SELECT COUNT(*) FROM users WHERE email = 'real.person@gmail.com')::int AS real`,
        )
      )[0]!;
    assert.ok((await count()).demo > 0);
    assert.equal(await removeDemoData(db), true);
    assert.deepEqual(await count(), { demo: 0, real: 1 });
    assert.equal(await removeDemoData(db), false, 'nothing left to remove the second time');
  });

  test('an owner can clear all test data before launch; owners and admins stay', async () => {
    await db.query(`INSERT INTO users (name, email, password_hash, role) VALUES ('Boss', 'boss@real.com', $1, 'owner')`, [
      await hashPassword('password123'),
    ]);
    const owner = await newClient().login('boss@real.com', 'password123');
    const { counts } = ok(await owner.get('/owner/test-data'));
    assert.ok(counts.customers >= 1);
    fails(await owner.post('/owner/test-data/clear', { confirm: 'yes' }), 409, 'not_confirmed');
    ok(await owner.post('/owner/test-data/clear', { confirm: 'DELETE' }));
    const after = ok(await owner.get('/owner/test-data')).counts;
    assert.deepEqual(after, {
      orders: 0,
      restaurants: 0,
      customers: 0,
      riders: 0,
      partners: 0,
      coupons: 0,
    });
    ok(await owner.get('/owner/settings'));
  });
});

describe('notification keys', () => {
  test('are made from JWT_SECRET when none are set, always the same, and valid', () => {
    const secret = 'a-production-secret-that-is-long-enough-1234567890';
    const keys = vapidKeysFrom(secret);
    assert.deepEqual(vapidKeysFrom(secret), keys);
    assert.notDeepEqual(vapidKeysFrom(secret + 'x'), keys);
    assert.equal(Buffer.from(keys.publicKey, 'base64url').length, 65);
    assert.equal(Buffer.from(keys.privateKey, 'base64url').length, 32);
    webpush.setVapidDetails('mailto:owner@example.com', keys.publicKey, keys.privateKey); // throws if invalid
    const env = readEnv({ JWT_SECRET: secret, OWNER_EMAIL: 'Boss@Example.com' }, { isProduction: true });
    assert.equal(env.push?.publicKey, keys.publicKey);
    assert.equal(env.push?.subject, 'mailto:boss@example.com');
    const own = readEnv({ JWT_SECRET: secret, VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }, { isProduction: true });
    assert.equal(own.push?.publicKey, 'pub');
    assert.equal(readEnv({}, { isProduction: false }).push, null);
  });
});
