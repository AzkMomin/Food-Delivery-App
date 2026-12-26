// Each test file gets a fresh database with the demo data. By default this is an
// in-memory Postgres (nothing to install). To run the same tests against a real
// server, set TEST_DATABASE_URL to a user that may create databases.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { createApp } from '../server/app.ts';
import { runMigrations } from '../server/db/migrate.ts';
import { createPgDb } from '../server/db/pg.ts';
import { createPgliteDb } from '../server/db/pglite.ts';
import type { Db } from '../server/db/types.ts';
import { DEMO_ACCOUNTS, seedDemoData } from '../server/seed/demo.ts';

async function createTestDatabase(): Promise<Db> {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) return createPgliteDb();
  const name = `test_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return createPgDb(new pg.Pool({ connectionString: url.href }));
}

export async function createMigratedDatabase(): Promise<Db> {
  const db = await createTestDatabase();
  await runMigrations(db);
  return db;
}

/** Most tests are about what happens after approval, so by default new orders go straight to the restaurant. */
export async function startTestApp({ orderApproval = false } = {}) {
  const db = await createTestDatabase();
  await runMigrations(db);
  await seedDemoData(db);
  await db.query("UPDATE settings SET data = data || jsonb_build_object('orderApproval', $1::boolean)", [orderApproval]);
  const app = createApp({
    db,
    env: { jwtSecret: 'test-secret-that-is-long-enough', isProduction: false, bootstrapOwner: null, demoAccounts: DEMO_ACCOUNTS },
  });
  return { db, app };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>['app'];

export function client(app: TestApp, ip = '10.0.0.1') {
  let cookie = '';
  /** Set by asApp(): the client then behaves like that phone app (header + login token). */
  let appKind = '';
  let token = '';
  async function send(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    const isRaw = body instanceof Uint8Array;
    const response = await app.request(
      `/api${path}`,
      {
        method,
        headers: {
          'x-requested-with': 'test',
          ...(body !== undefined && !isRaw ? { 'content-type': 'application/json' } : {}),
          ...(cookie ? { cookie } : {}),
          ...(appKind ? { 'x-app-kind': appKind } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...extraHeaders,
        },
        body: body === undefined ? undefined : isRaw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
      },
      { ip },
    );
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0]!;
    const type = response.headers.get('content-type') ?? '';
    const data: any = type.includes('json') ? await response.json() : await response.text();
    if (data && typeof data === 'object' && typeof data.token === 'string') token = data.token;
    return { status: response.status, data, headers: response.headers };
  }

  const api = {
    send,
    get: (path: string) => send('GET', path),
    post: (path: string, body: unknown = {}) => send('POST', path, body),
    put: (path: string, body: unknown = {}) => send('PUT', path, body),
    patch: (path: string, body: unknown = {}) => send('PATCH', path, body),
    del: (path: string) => send('DELETE', path),
    cookie: () => cookie,
    token: () => token,
    /** Act like one of the phone apps from now on. */
    asApp(kind: 'customer' | 'rider' | 'partner') {
      appKind = kind;
      return api;
    },
    setCookie: (value: string) => {
      cookie = value;
    },
    async login(email: string, password = 'demo1234') {
      const res = await send('POST', '/auth/login', { email, password });
      assert.equal(res.status, 200, `login ${email}: ${JSON.stringify(res.data)}`);
      return api;
    },
  };
  return api;
}

export function ok(res: { status: number; data: any }, status = 200) {
  assert.equal(res.status, status, JSON.stringify(res.data));
  return res.data;
}

export function fails(res: { status: number; data: any }, status: number, code?: string) {
  assert.equal(res.status, status, JSON.stringify(res.data));
  if (code) assert.equal(res.data.error.code, code, JSON.stringify(res.data));
  return res.data.error;
}

/** Changes owner settings for a test, and returns a function that puts them back. */
export async function changeSettings(app: TestApp, patch: Record<string, unknown>, ip = '10.250.0.1') {
  const owner = await client(app, ip).login('owner@demo.com');
  const { settings } = ok(await owner.get('/owner/settings'));
  ok(await owner.put('/owner/settings', { ...settings, ...patch }));
  return async () => {
    ok(await owner.put('/owner/settings', settings));
  };
}

let phones = 0;
/** A phone number no other test uses. */
export const newPhone = () => `97${String(++phones).padStart(8, '0')}`;

/** Phone number -> OTP -> the server's answer (logged in, or a ticket for a new account). */
export async function otpLogin(db: Db, who: ReturnType<typeof client>, role: 'customer' | 'rider' | 'restaurant', phone: string) {
  ok(await who.post('/auth/otp/send', { role, phone }));
  const [row] = await db.query<{ code_plain: string }>('SELECT code_plain FROM otp_codes WHERE role = $1 AND phone = $2', [role, phone]);
  return ok(await who.post('/auth/otp/verify', { role, phone, code: row!.code_plain }));
}

/** Creates a customer the way the app does, and leaves them logged in. */
export async function signUpCustomer(db: Db, who: ReturnType<typeof client>, extra: Record<string, unknown> = {}, phone = newPhone()) {
  const { ticket } = await otpLogin(db, who, 'customer', phone);
  return ok(await who.post('/auth/register', { ticket, name: 'New Customer', language: 'en', diet: ['veg', 'nonveg'], tastes: [], ...extra }), 201).user;
}
