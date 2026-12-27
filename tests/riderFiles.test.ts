// Riders' private papers and details, logging in with mobile number and password, and who may reset whose password.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Db } from '../server/db/types.ts';
import { client, fails, newPhone, ok, otpLogin, startTestApp, type TestApp } from './helpers.ts';

let db: Db;
let app: TestApp;
before(async () => ({ db, app } = await startTestApp()));
after(() => db.close());

let ips = 0;
const newClient = () => client(app, `10.9.0.${++ips}`);
const login = (who: string) => newClient().login(`${who}@demo.com`);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const photo = { 'content-type': 'image/png' };

const details = {
  address: '12 Kamatghar Road, Bhiwandi',
  alternatePhone: '+91 98123 00001',
  licenceNumber: 'mh04 2018 0012345',
  accountName: 'Zaid Khan',
  accountNumber: '1234 5678 9012',
  ifsc: 'sbin0001234',
};
async function newRider(extra: Record<string, unknown> = {}) {
  const phone = newPhone();
  const admin = await login('admin');
  const { id } = ok(await admin.post('/admin/users', { role: 'rider', name: 'Zaid Khan', phone, vehicleNumber: 'MH04ZZ1234', ...details, ...extra }), 201);
  return { id: id as number, phone, admin };
}

describe("a rider's file", () => {
  test('admins enter it when they create the rider, and change it later', async () => {
    const { id, admin } = await newRider();
    const { file } = ok(await admin.get(`/rider-files/${id}`));
    assert.deepEqual(file.details, { ...details, alternatePhone: '9812300001', licenceNumber: 'MH0420180012345', accountNumber: '123456789012', ifsc: 'SBIN0001234' });
    const body = { ...file.details, vehicleType: 'scooter', vehicleNumber: 'MH04AA0001', email: 'zaid.khan@test.com' };
    fails(await admin.put(`/rider-files/${id}`, { ...body, ifsc: '' }), 400);
    fails(await admin.put(`/rider-files/${id}`, { ...body, ifsc: 'WRONG' }), 400);
    fails(await admin.put(`/rider-files/${id}`, { ...body, email: 'admin@demo.com' }), 409, 'email_taken');
    const saved = ok(await admin.put(`/rider-files/${id}`, body)).file;
    assert.deepEqual([saved.email, saved.vehicleType, saved.vehicleNumber], ['zaid.khan@test.com', 'scooter', 'MH04AA0001']);
    fails(await admin.post('/admin/users', { role: 'rider', name: 'Half Bank', phone: newPhone(), vehicleNumber: 'MH04ZZ1', accountNumber: '123456789012' }), 400);
  });

  test('papers are private: only the rider and staff can open them', async () => {
    const { id, phone, admin } = await newRider();
    const rider = newClient().asApp('rider');
    await otpLogin(db, rider, 'rider', phone);
    const path = `/rider-files/${id}/documents/aadhaar`;
    fails(await rider.get(path), 404);
    fails(await rider.send('PUT', path, new Uint8Array([1, 2, 3]), photo), 400);
    fails(await rider.send('PUT', `/rider-files/${id}/documents/passport`, PNG, photo), 404);
    assert.deepEqual(ok(await rider.send('PUT', path, PNG, photo)).file.documents.map((d: any) => d.kind), ['aadhaar']);
    const picture = await rider.get(path);
    assert.equal(picture.status, 200);
    assert.equal(picture.headers.get('cache-control'), 'private, no-store');
    ok(await (await login('owner')).get(path));
    ok(await admin.send('PUT', `/rider-files/${id}/documents/pan`, PNG, photo));
    assert.equal(ok(await admin.get('/admin/users?role=rider')).users.find((u: any) => u.id === id).rider.documents, 2);

    // Not another rider, a restaurant, a customer or a visitor.
    const other = await newClient().asApp('rider').login('rider@demo.com');
    for (const p of [path, `/rider-files/${id}`]) {
      fails(await other.get(p), 404);
      fails(await (await login('partner')).get(p), 403);
      fails(await (await login('customer')).get(p), 403);
      fails(await newClient().get(p), 401);
    }
    fails(await other.send('PUT', path, PNG, photo), 404);
    // The pictures are not among the public images.
    assert.equal((await db.query('SELECT 1 FROM images')).length, 0);
    // Riders do not change their bank account themselves, and do not delete papers.
    fails(await rider.put(`/rider-files/${id}`, { ...details, vehicleType: 'scooter', vehicleNumber: 'X' }), 403);
    fails(await rider.del(path), 403);
    assert.deepEqual(ok(await admin.del(path)).file.documents.map((d: any) => d.kind), ['pan']);
  });

  test('a rider waiting for approval can already send papers', async () => {
    const phone = newPhone();
    const rider = newClient().asApp('rider');
    const { ticket } = await otpLogin(db, rider, 'rider', phone);
    const { user } = ok(await rider.post('/auth/register/rider', { ticket, name: 'Naya Rider', vehicleType: 'motorbike', vehicleNumber: 'MH04NN1' }), 201);
    assert.equal(user.status, 'pending');
    ok(await rider.send('PUT', `/rider-files/${user.id}/documents/licence`, PNG, photo));
    ok(await (await login('admin')).get(`/rider-files/${user.id}/documents/licence`));
  });
});

describe('passwords', () => {
  test('a rider can log in with mobile number and password, and still with an OTP', async () => {
    const { phone } = await newRider({ password: 'pehla-pass-1' });
    const rider = newClient().asApp('rider');
    ok(await rider.post('/auth/login', { email: `+91 ${phone}`, password: 'pehla-pass-1', role: 'rider' }));
    fails(await rider.post('/auth/login', { email: phone, password: 'wrong-pass', role: 'rider' }), 401, 'invalid_login');
    // The same number in another role is another account.
    fails(await newClient().post('/auth/login', { email: phone, password: 'pehla-pass-1', role: 'restaurant' }), 401);
    fails(await newClient().post('/auth/login', { email: phone, password: 'pehla-pass-1' }), 400);
    ok(await rider.post('/auth/password', { currentPassword: 'pehla-pass-1', newPassword: 'doosra-pass-2' }));
    ok(await newClient().asApp('rider').post('/auth/login', { email: phone, password: 'doosra-pass-2', role: 'rider' }));
    assert.equal((await otpLogin(db, newClient().asApp('rider'), 'rider', phone)).isNew, false);
  });

  test('without a password set, no password works', async () => {
    const { phone } = await newRider();
    for (const password of ['', 'password123'])
      assert.notEqual((await newClient().asApp('rider').post('/auth/login', { email: phone, password, role: 'rider' })).status, 200);
  });

  test('admins and owners reset riders, restaurants and admins; nobody but an owner touches an owner', async () => {
    const { id, phone, admin } = await newRider();
    const owner = await login('owner');
    const idOf = async (email: string) => (await db.query<{ id: number }>('SELECT id FROM users WHERE email = $1', [email]))[0]!.id;

    ok(await admin.post(`/admin/users/${id}/password`, { password: 'naya-pass-1' }));
    ok(await newClient().asApp('rider').post('/auth/login', { email: phone, password: 'naya-pass-1', role: 'rider' }));

    const partner = await login('partner2');
    ok(await admin.post(`/admin/users/${await idOf('partner2@demo.com')}/password`, { password: 'naya-pass-2' }));
    fails(await partner.get('/partner/restaurant'), 401); // logged out everywhere
    await newClient().login('partner2@demo.com', 'naya-pass-2');

    const second = ok(await owner.post('/owner/staff', { role: 'admin', name: 'Second Admin', email: 'admin2@test.com', phone: '9812300077', password: 'second-pass' }), 201).id;
    assert.ok(ok(await admin.get('/admin/admins')).admins.some((a: any) => a.id === second && !('password_hash' in a)));
    ok(await admin.post(`/admin/users/${second}/password`, { password: 'naya-pass-3' }));
    const admin2 = await newClient().login('admin2@test.com', 'naya-pass-3');
    ok(await owner.post(`/admin/users/${second}/password`, { password: 'naya-pass-4' }));
    fails(await admin2.get('/admin/overview'), 401);

    fails(await admin.post(`/admin/users/${await idOf('owner@demo.com')}/password`, { password: 'naya-pass-5' }), 403);
    fails(await admin.post(`/admin/users/${await idOf('admin@demo.com')}/password`, { password: 'naya-pass-6' }), 409);
    fails(await (await login('partner')).post(`/admin/users/${id}/password`, { password: 'naya-pass-7' }), 403);
    // Admins still cannot disable another admin.
    fails(await admin.patch(`/admin/users/${second}/status`, { status: 'disabled' }), 403);
  });
});
