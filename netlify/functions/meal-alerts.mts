// Sends customers a meal-time food suggestion as a notification, four times a day:
// 03:00, 07:00, 12:00 and 15:00 UTC = 8:30, 12:30, 17:30 and 20:30 in India (UTC+5:30),
// the alert hours in MEALS (shared/constants.ts). It runs only at those times, so the
// database is not woken up every hour (on Netlify, an awake database uses credits).
// For another time zone, change the hours below to the UTC times of the alert hours.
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

export const config: Config = { schedule: '0 3,7,12,15 * * *' };
