// Runs the app on your computer (npm run dev) or on any Node server (npm start).
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { createApp } from './app.ts';
import { runMigrations } from './db/migrate.ts';
import { createPgDb } from './db/pg.ts';
import { readEnv } from './env.ts';
import { DEMO_ACCOUNTS, removeDemoData, seedDemoData } from './seed/demo.ts';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: that is fine.
}

const production = process.argv.includes('--production') || process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT ?? process.env.API_PORT ?? (production ? 3000 : 8787));
const databaseUrl = process.env.DATABASE_URL;

async function openDatabase() {
  if (databaseUrl) return createPgDb(new pg.Pool({ connectionString: databaseUrl }));
  // A real Postgres stored in the .data folder. Nothing to install.
  mkdirSync('.data', { recursive: true });
  const { createPgliteDb } = await import('./db/pglite.ts');
  return createPgliteDb('.data/db');
}

/** Development keeps a random secret in .data so you stay signed in after restarts. */
function developmentSecret(): string {
  const file = '.data/jwt-secret';
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  mkdirSync('.data', { recursive: true });
  const secret = randomBytes(32).toString('hex');
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

if (production && !process.env.JWT_SECRET) {
  console.error('Set the JWT_SECRET environment variable before starting in production.');
  process.exit(1);
}

const db = await openDatabase();
await runMigrations(db, (message) => console.log(`[db] ${message}`));

// Demo data: always on your own computer (unless SEED_DEMO=false), and on a
// server only when DEMO_MODE=true. See "Demo mode" in README.md.
const demoMode = process.env.DEMO_MODE === 'true';
const demo = demoMode || (!production && !databaseUrl && process.env.SEED_DEMO !== 'false');
if (demo && (await seedDemoData(db, { besideRealData: demoMode }))) console.log('[db] Added demo restaurants, orders and accounts.');
// On a server with demo mode off, no demo accounts or restaurants should be left.
if (!demo && production && (await removeDemoData(db))) console.log('[db] Removed the demo data (DEMO_MODE is off).');

const env = readEnv(process.env, {
  isProduction: production,
  jwtSecret: production ? undefined : developmentSecret(),
  demoAccounts: demo ? DEMO_ACCOUNTS : null,
});
const api = createApp({ db, env });

const server = new Hono();
server.all('/api/*', (c) => api.fetch(c.req.raw, { ip: getConnInfo(c).remote.address }));

if (production) {
  if (!existsSync('dist/index.html')) {
    console.error('The website has not been built. Run "npm run build" first.');
    process.exit(1);
  }
  server.use('*', async (c, next) => {
    await next();
    c.header('X-Frame-Options', 'DENY');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
  });
  server.use('*', serveStatic({ root: './dist' }));
  server.get('*', serveStatic({ path: './dist/index.html' }));
}

const listener = serve({ fetch: server.fetch, port }, () => {
  console.log(production ? `App running on http://localhost:${port}` : `API running on http://localhost:${port}`);
});

async function shutdown() {
  listener.close();
  await db.close().catch(() => undefined);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
