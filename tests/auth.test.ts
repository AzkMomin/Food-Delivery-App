import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../server/app.ts';
import { sendOtp } from '../server/services/otp.ts';
import { sendOtpSms, smsRequest } from '../server/services/sms.ts';
import { client, fails, ok, otpLogin, signUpCustomer, startTestApp, type TestApp } from './helpers.ts';
import type { Db } from '../server/db/types.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

const setCode = (role: string, phone: string, sql: string) => db.query(`UPDATE otp_codes SET ${sql} WHERE role = $1 AND phone = $2`, [role, phone]);
const codeOf = async (role: string, phone: string) =>
  (await db.query<{ code_plain: string }>('SELECT code_plain FROM otp_codes WHERE role = $1 AND phone = $2', [role, phone]))[0]!.code_plain;
const wrongCode = (code: string) => (code === '0000' ? '1111' : '0000');

describe('phone number and OTP', () => {
  const phone = '9876543210';

  test('a new number answers the questions once; the next login goes straight in', async () => {
    const who = client(app, '10.1.0.1');
    ok(await who.post('/auth/otp/send', { role: 'customer', phone: '+91 98765 43210' }));
    const code = await codeOf('customer', phone);
    assert.match(code, /^\d{4}$/);
    const first = ok(await who.post('/auth/otp/verify', { role: 'customer', phone, code }));
    assert.equal(first.isNew, true);
    assert.equal(ok(await who.get('/auth/me')).user, null, 'not logged in before the account exists');
    const body = { ticket: first.ticket, name: 'Test Person', language: 'te', diet: ['veg'], tastes: ['hot'] };
    const { user } = ok(await who.post('/auth/register', body), 201);
    assert.deepEqual([user.role, user.phone, user.language, user.email, user.hasPassword], ['customer', phone, 'te', '', false]);
    assert.deepEqual(ok(await who.get('/me/preferences')).preferences.tastes, ['hot']);
    // The form sent twice does not make two accounts.
    assert.equal(ok(await client(app, '10.1.0.2').post('/auth/register', body), 201).user.id, user.id);

    // The same code cannot be used again.
    fails(await who.post('/auth/otp/verify', { role: 'customer', phone, code }), 400, 'otp_expired');
    const newInstall = client(app, '10.1.0.9');
    const again = await otpLogin(db, newInstall, 'customer', phone);
    assert.equal(again.isNew, false);
    assert.equal(again.user.id, user.id);
    assert.equal(ok(await newInstall.get('/auth/me')).user.name, 'Test Person');
  });

  test('wrong, expired and guessed codes are refused', async () => {
    const who = client(app, '10.1.0.3');
    const number = '9800011122';
    const send = () => who.post('/auth/otp/send', { role: 'customer', phone: number });
    const verify = (code: string) => who.post('/auth/otp/verify', { role: 'customer', phone: number, code });
    ok(await send());
    const code = await codeOf('customer', number);
    ok(await send());
    assert.equal(await codeOf('customer', number), code, 'asking again at once does not change the code');
    assert.match(fails(await verify(wrongCode(code)), 400, 'invalid_otp').message, /Invalid OTP/);
    // Another role's code does not work here.
    fails(await who.post('/auth/otp/verify', { role: 'restaurant', phone: number, code }), 400, 'otp_expired');
    await setCode('customer', number, "expires_at = now() - interval '1 second'");
    fails(await verify(code), 400, 'otp_expired');
    await setCode('customer', number, "expires_at = now() + interval '3 minutes', attempts = 5");
    fails(await verify(code), 400, 'otp_locked');
    fails(await who.post('/auth/otp/send', { role: 'customer', phone: '12345' }), 400, 'validation_failed');
    fails(await who.post('/auth/otp/send', { role: 'owner', phone: number }), 400, 'validation_failed');
  });

  test('a number cannot be asked for codes without end', async () => {
    const who = client(app, '10.1.0.12');
    const send = () => who.post('/auth/otp/send', { role: 'customer', phone: '9800011133' });
    for (let i = 0; i < 6; i++) {
      ok(await send());
      await setCode('customer', '9800011133', "created_at = now() - interval '1 minute'");
    }
    fails(await send(), 429);
  });

  test('nobody can sign up without proving the number', async () => {
    const who = client(app, '10.1.0.4');
    const body = { name: 'Sneaky', language: 'en', diet: ['veg'], tastes: [] };
    fails(await who.post('/auth/register', { ...body, ticket: 'made-up' }), 400, 'ticket_expired');
    const { ticket } = await otpLogin(db, who, 'customer', '9800011144');
    fails(await who.post('/auth/register/rider', { ...body, ticket, vehicleType: 'bicycle' }), 400, 'ticket_expired');
    who.setCookie(`session=${ticket}`);
    assert.equal(ok(await who.get('/auth/me')).user, null, 'the ticket is not a login');
  });

  test('older accounts are found by their number, and disabled ones stay out', async () => {
    const [sara] = await db.query<{ id: number; phone: string }>("SELECT id, phone FROM users WHERE email = 'sara@demo.com'");
    const found = await otpLogin(db, client(app, '10.1.0.13'), 'customer', sara!.phone);
    assert.equal(found.user.id, sara!.id);
    await db.query("UPDATE users SET status = 'disabled' WHERE id = $1", [sara!.id]);
    const who = client(app, '10.1.0.14');
    ok(await who.post('/auth/otp/send', { role: 'customer', phone: sara!.phone }));
    fails(await who.post('/auth/otp/verify', { role: 'customer', phone: sara!.phone, code: await codeOf('customer', sara!.phone) }), 403);
    await db.query("UPDATE users SET status = 'active' WHERE id = $1", [sara!.id]);
  });

  test('the owner sees waiting codes only while there is no SMS service; admins never do', async () => {
    ok(await client(app, '10.1.0.15').post('/auth/otp/send', { role: 'customer', phone: '9800011155' }));
    const owner = await client(app, '10.1.0.23').login('owner@demo.com');
    const { codes, smsReady } = ok(await owner.get('/owner/login-codes'));
    assert.equal(smsReady, false);
    assert.equal(codes.find((c: any) => c.phone === '9800011155').code, await codeOf('customer', '9800011155'));
    fails(await (await client(app, '10.1.0.24').login('admin@demo.com')).get('/owner/login-codes'), 403);
    // With an SMS service the plain code is never stored.
    await setCode('customer', '9800011155', "created_at = now() - interval '1 minute'");
    const env = { jwtSecret: 'test-secret-that-is-long-enough', isProduction: false, bootstrapOwner: null, demoAccounts: null };
    const sms = { provider: 'msg91' as const, apiKey: 'k', templateId: 't', senderId: '' };
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response('{"type":"success"}')) as typeof fetch;
    try {
      await sendOtp(db, { ...env, sms }, 'customer', '9800011155');
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.equal(await codeOf('customer', '9800011155'), null);
  });

  test('the phone number cannot be changed in the profile, the language can', async () => {
    const who = client(app, '10.1.0.16');
    const user = await signUpCustomer(db, who);
    fails(await who.patch('/auth/profile', { name: 'New Name', phone: '9800000001' }), 409, 'phone_locked');
    assert.equal(ok(await who.patch('/auth/profile', { name: 'New Name', phone: user.phone })).user.name, 'New Name');
    ok(await who.put('/auth/language', { language: 'mr' }));
    assert.equal(ok(await who.get('/auth/me')).user.language, 'mr');
    fails(await who.put('/auth/language', { language: 'fr' }), 400);
  });

  test('admins and owners see what a customer told us', async () => {
    const user = await signUpCustomer(db, client(app, '10.1.0.17'), { name: 'Detail Person', language: 'hi', diet: ['nonveg'], tastes: ['hot', 'crispy'] });
    for (const email of ['admin@demo.com', 'owner@demo.com']) {
      const { customer } = ok(await (await client(app, '10.1.0.18').login(email)).get(`/admin/customers/${user.id}`));
      assert.deepEqual([customer.user.language, customer.user.phone, customer.preferences.diet, customer.preferences.tastes], ['hi', user.phone, ['nonveg'], ['hot', 'crispy']]);
      assert.equal(customer.orders.total, 0);
    }
    fails(await client(app, '10.1.0.19').get(`/admin/customers/${user.id}`), 401);
  });

  test('restaurants that match a customer come first, and all others still show', async () => {
    const everyone = ok(await client(app, '10.1.0.21').get('/restaurants')).restaurants;
    const sweet = client(app, '10.1.0.22');
    await signUpCustomer(db, sweet, { tastes: ['sweet'] });
    const list = ok(await sweet.get('/restaurants')).restaurants;
    assert.equal(list.length, everyone.length);
    assert.equal(list[0].forYou, true);
    assert.equal(list[0].slug, 'sweet-tooth-bakehouse');
    const open = list.filter((r: any) => r.isOpen);
    const firstOther = open.findIndex((r: any) => !r.forYou);
    assert.ok(firstOther === -1 || open.slice(firstOther).every((r: any) => !r.forYou), 'matches are all on top');
  });

  test('each SMS company gets the request it expects', async () => {
    const base = { apiKey: 'key', templateId: 'T1', senderId: 'WAHZKA' };
    const msg91 = smsRequest({ ...base, provider: 'msg91' }, phone, '0427');
    assert.match(msg91.url, /mobile=919876543210&otp=0427/);
    const fast = JSON.parse(String(smsRequest({ ...base, provider: 'fast2sms' }, phone, '0427').init.body));
    assert.deepEqual([fast.numbers, fast.variables_values, fast.message], [phone, '0427', 'T1']);
    assert.match(smsRequest({ ...base, provider: '2factor' }, phone, '0427').url, /\/key\/SMS\/9876543210\/0427\/T1$/);
    const reply = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
    await sendOtpSms({ ...base, provider: 'msg91' }, phone, '0427', reply({ type: 'success' }));
    await assert.rejects(sendOtpSms({ ...base, provider: 'msg91' }, phone, '0427', reply({ type: 'error' })), /could not send the OTP/);
  });
});

describe('accounts', () => {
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
    rider.asApp('rider');
    const riderTicket = (await otpLogin(db, rider, 'rider', '9800022211')).ticket;
    ok(await rider.post('/auth/register/rider', { ticket: riderTicket, name: 'Fast Rider', vehicleType: 'motorbike', vehicleNumber: 'MH12 XY 1' }), 201);
    fails(await rider.get('/rider/orders/available'), 403, 'account_pending');

    const partner = client(app, '10.1.0.7');
    ok(
      await partner.post('/auth/register/restaurant', {
        ticket: (await otpLogin(db, partner, 'restaurant', '9800022212')).ticket,
        name: 'Kitchen Owner',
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
        ticket: (await otpLogin(db, partner, 'restaurant', '9800022213')).ticket,
        name: 'Kitchen Owner',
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
