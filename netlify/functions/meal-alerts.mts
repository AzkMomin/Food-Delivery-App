// Every hour, on the hour (UTC): at meal times this sends customers a food
// suggestion as a notification. In India (UTC+5:30) it runs at :30 past each hour,
// so the alerts go out at 8:30, 12:30, 17:30 and 20:30 (see MEALS in shared/constants.ts).
import { getDatabase } from '@netlify/database';
import type { Config } from '@netlify/functions';
import pg from 'pg';
import { createPgDb, type PgPoolLike } from '../../server/db/pg.ts';
import { readEnv } from '../../server/env.ts';
import { sendMealAlerts } from '../../server/services/mealAlerts.ts';

export default async () => {
  const pool = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 }) : getDatabase().pool;
  const db = createPgDb(pool as unknown as PgPoolLike);
  const result = await sendMealAlerts(db, readEnv(process.env, { isProduction: true }), new Date());
  console.log('[meal-alerts]', JSON.stringify(result));
};

export const config: Config = { schedule: '@hourly' };
