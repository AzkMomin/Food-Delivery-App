import type { Queryable } from '../db/types.ts';
import { tooManyRequests } from './errors.ts';

/**
 * Allows `limit` calls per `windowSeconds` for one key. The counter lives in the
 * database so the limit holds across all server instances.
 */
export async function rateLimit(db: Queryable, key: string, limit: number, windowSeconds: number): Promise<void> {
  const [row] = await db.query<{ hits: number }>(
    `INSERT INTO rate_limits (key, hits, window_start) VALUES ($1, 1, now())
     ON CONFLICT (key) DO UPDATE SET
       hits = CASE WHEN rate_limits.window_start < now() - make_interval(secs => $2) THEN 1 ELSE rate_limits.hits + 1 END,
       window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => $2) THEN now() ELSE rate_limits.window_start END
     RETURNING hits`,
    [key, windowSeconds],
  );
  if (row && row.hits > limit) throw tooManyRequests();
}

export async function clearRateLimit(db: Queryable, key: string): Promise<void> {
  await db.query('DELETE FROM rate_limits WHERE key = $1', [key]);
}
