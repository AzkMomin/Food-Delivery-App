// Runs the API as one Netlify Function that answers every /api/... address.
import { getDatabase } from '@netlify/database';
import type { Config, Context } from '@netlify/functions';
import pg from 'pg';
import { createApp } from '../../server/app.ts';
import { createPgDb, type PgPoolLike } from '../../server/db/pg.ts';
import { readEnv } from '../../server/env.ts';

let app: ReturnType<typeof createApp> | null = null;

function getApp() {
  if (app) return app;
  // DATABASE_URL lets you use your own Postgres; otherwise Netlify Database is used.
  const pool = process.env.DATABASE_URL
    ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 })
    : getDatabase().pool;
  app = createApp({ db: createPgDb(pool as unknown as PgPoolLike), env: readEnv(process.env, { isProduction: true }) });
  return app;
}

export default async (request: Request, context: Context) => {
  try {
    return await getApp().fetch(request, { ip: context.ip });
  } catch (error) {
    console.error('[api] could not start:', error);
    return Response.json(
      { error: { code: 'server_misconfigured', message: 'The server could not start. Check the function logs in Netlify.' } },
      { status: 500 },
    );
  }
};

export const config: Config = { path: '/api/*' };
