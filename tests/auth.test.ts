import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../server/app.ts';
import { client, fails, ok, startTestApp, type TestApp } from './helpers.ts';
import type { Db } from '../server/db/types.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

const newCustomer = { name: 'Test Person', email: 'Test.Person@Example.com', phone: '98765 43210', password: 'password123' };

describe('accounts', () => {
  test('customers can register, sign out and sign in again', async () => {
    const user = client(app, '10.1.0.1');
    const registered = ok(await user.post('/auth/register', newCustomer), 201);
    assert.equal(registered.user.role, 'customer');
    assert.equal(registered.user.email, 'test.person@example.com');
    assert.equal(registered.user.phone, '9876543210');
    ok(await user.post('/auth/logout'));
    assert.equal(ok(await user.get('/auth/me')).user, null);
    await user.login('test.person@example.com', 'password123');
    assert.equal(ok(await user.get('/auth/me')).user.name, 'Test Person');
  });

  test('duplicate email, weak password and bad input are rejected with clear messages', async () => {
    const user = client(app, '10.1.0.2');
    fails(await user.post('/auth/register', newCustomer), 409, 'email_taken');
    const weak = fails(await user.post('/auth/register', { ...newCustomer, email: 'x@y.com', password: 'short' }), 400, 'validation_failed');
    assert.match(weak.message, /at least 8/);
    fails(await user.post('/auth/register', { ...newCustomer, email: 'not-an-email' }), 400);
    fails(await user.send('POST', '/auth/register', undefined), 400);
  });

  test('the session cookie is httpOnly and requests without the app header are refused', async () => {
    const user = client(app, '10.1.0.3');
    const res = await user.post('/auth/login', { email: 'customer@demo.com', password: 'demo1234' });
    assert.match(res.headers.get('set-cookie') ?? '', /HttpOnly/);
    assert.match(res.headers.get('set-cookie') ?? '', /SameSite=Lax/);
    const forged = await app.request('/api/auth/logout', { method: 'POST', headers: { cookie: user.cookie() } });
    assert.equal(forged.status, 403);
  });

  test('a forged token does not sign anyone in', async () => {
    const user = client(app);
    user.setCookie('session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwidHYiOjB9.invalid');
    assert.equal(ok(await user.get('/auth/me')).user, null);
  });

  test('changing the password signs out other devices', async () => {
    const phone = client(app, '10.1.0.4');
    const laptop = client(app, '10.1.0.5');
    await phone.login('rahul@demo.com');
    await laptop.login('rahul@demo.com');
    fails(await phone.post('/auth/password', { currentPassword: 'wrong', newPassword: 'newpassword1' }), 400);
    ok(await phone.post('/auth/password', { currentPassword: 'demo1234', newPassword: 'newpassword1' }));
    assert.equal(ok(await phone.get('/auth/me')).user.email, 'rahul@demo.com');
    assert.equal(ok(await laptop.get('/auth/me')).user, null);
  });

  test('repeated wrong passwords are blocked for a while', async () => {
    const attacker = client(app, '10.9.9.9');
    for (let i = 0; i < 10; i++) fails(await attacker.post('/auth/login', { email: 'sara@demo.com', password: 'nope' }), 401, 'invalid_login');
    fails(await attacker.post('/auth/login', { email: 'sara@demo.com', password: 'demo1234' }), 429);
  });

  test('new riders and restaurant partners wait for approval', async () => {
    const rider = client(app, '10.1.0.6');
    ok(await rider.post('/auth/register/rider', { ...newCustomer, email: 'fast@rider.com', vehicleType: 'motorbike', vehicleNumber: 'MH12 XY 1' }), 201);
    fails(await rider.get('/rider/orders/available'), 403, 'account_pending');

    const partner = client(app, '10.1.0.7');
    ok(
      await partner.post('/auth/register/restaurant', {
        ...newCustomer,
        email: 'new@kitchen.com',
        restaurantName: 'New Kitchen',
        address: '1 Main Road',
        city: 'Bhiwandi',
        pincode: '421302',
        cuisines: ['Thali'],
        fssaiNumber: '1234 5678 9012 34',
        lat: 19.2941,
        lng: 73.0602,
      }),
      201,
    );
    assert.equal(ok(await partner.get('/partner/restaurant')).restaurant.fssaiNumber, '12345678901234');
    fails(await partner.get('/partner/orders'), 403, 'account_pending');
    fails(await partner.get('/partner/sales'), 403, 'account_pending');
    ok(await partner.get('/partner/restaurant'));
    ok(await partner.post('/partner/categories', { name: 'Meals' }), 201);

    const admin = await client(app, '10.1.0.8').login('admin@demo.com');
    const list = ok(await admin.get('/admin/restaurants')).restaurants;
    const kitchen = list.find((r: any) => r.name === 'New Kitchen');
    assert.equal(kitchen.status, 'pending');
    ok(await admin.patch(`/admin/restaurants/${kitchen.id}/status`, { status: 'active' }));
    ok(await partner.get('/partner/orders'));
  });

  test('an FSSAI licence number must be 14 digits', async () => {
    const partner = client(app, '10.1.0.20');
    const res = fails(
      await partner.post('/auth/register/restaurant', {
        ...newCustomer,
        email: 'short@kitchen.com',
        restaurantName: 'Short Number',
        address: '1 Main Road',
        city: 'Bhiwandi',
        pincode: '421302',
        cuisines: ['Thali'],
        fssaiNumber: '12345',
      }),
      400,
      'validation_failed',
    );
    assert.equal(res.details[0].field, 'fssaiNumber');
  });

  test('the role chosen on the login page must match the account', async () => {
    const person = client(app, '10.1.0.30');
    const signedIn = ok(await person.post('/auth/login', { email: 'customer@demo.com', password: 'demo1234', role: 'customer' }));
    assert.equal(signedIn.user.role, 'customer');
    ok(await person.post('/auth/logout'));

    const wrong = fails(await person.post('/auth/login', { email: 'owner@demo.com', password: 'demo1234', role: 'customer' }), 403, 'wrong_role');
    assert.equal(wrong.details.role, 'owner');
    assert.match(wrong.message, /owner account/);
    assert.equal(ok(await person.get('/auth/me')).user, null, 'no session is started for the wrong role');

    // A wrong password never reveals which role an email belongs to.
    fails(await person.post('/auth/login', { email: 'owner@demo.com', password: 'wrong-password', role: 'customer' }), 401, 'invalid_login');
    fails(await person.post('/auth/login', { email: 'owner@demo.com', password: 'demo1234', role: 'chef' }), 400, 'validation_failed');
  });

  test('the first owner is created from the environment only once', async () => {
    const env = {
      jwtSecret: 'test-secret-that-is-long-enough',
      isProduction: false,
      bootstrapOwner: { email: 'boss@shop.com', password: 'bosspassword', name: 'Boss' },
      demoAccounts: null,
    };
    const other = await startTestApp();
    await other.db.query("DELETE FROM ledger_entries");
    await other.db.query("UPDATE users SET role = 'admin' WHERE role = 'owner'");
    const fresh = createApp({ db: other.db, env });
    await client(fresh).login('boss@shop.com', 'bosspassword');
    const second = createApp({ db: other.db, env: { ...env, bootstrapOwner: { ...env.bootstrapOwner, email: 'sneaky@shop.com' } } });
    fails(await client(second).post('/auth/login', { email: 'sneaky@shop.com', password: 'bosspassword' }), 401);
    await other.db.close();
  });
});
