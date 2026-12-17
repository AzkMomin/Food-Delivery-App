// Runs the API as one Netlify Function that answers every /api/... address.
import { getDatabase } from '@netlify/database';
import type { Config, Context } from '@netlify/functions';
import pg from 'pg';
import { createApp } from '../../server/app.ts';
import { createPgDb, type PgPoolLike } from '../../server/db/pg.ts';
import { readEnv } from '../../server/env.ts';
import { DEMO_ACCOUNTS, removeDemoData, seedDemoData } from '../../server/seed/demo.ts';

// DEMO_MODE=true adds the demo accounts and restaurants, for trying the app.
// Never on the site real customers use: see "Demo mode" in README.md.
const demoMode = process.env.DEMO_MODE === 'true';

let app: ReturnType<typeof createApp> | null = null;
let demoReady: Promise<unknown> | null = null;

function getApp() {
  if (app) return app;
  // DATABASE_URL lets you use your own Postgres; otherwise Netlify Database is used.
  const pool = process.env.DATABASE_URL
    ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 })
    : getDatabase().pool;
  const db = createPgDb(pool as unknown as PgPoolLike);
  if (demoMode) {
    demoReady = seedDemoData(db, { besideRealData: true }).catch((error) => {
      app = null; // try again on the next request
      throw error;
    });
  } else {
    // Demo mode is off: make sure no demo accounts or restaurants are left.
    demoReady = removeDemoData(db)
      .then((removed) => removed && console.log('[api] Removed the demo data (DEMO_MODE is off).'))
      .catch((error) => console.error('[api] Could not remove the demo data:', error));
  }
  app = createApp({ db, env: readEnv(process.env, { isProduction: true, demoAccounts: demoMode ? DEMO_ACCOUNTS : null }) });
  return app;
}

export default async (request: Request, context: Context) => {
  try {
    const current = getApp();
    await demoReady;
    return await current.fetch(request, { ip: context.ip });
  } catch (error) {
    console.error('[api] could not start:', error);
    return Response.json(
      { error: { code: 'server_misconfigured', message: 'The server could not start. Check the function logs in Netlify.' } },
      { status: 500 },
    );
  }
};

export const config: Config = { path: '/api/*' };
