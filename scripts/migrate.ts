// "npm run db:migrate": creates or updates the tables in DATABASE_URL.
// Netlify updates its own database on every deploy. When you use your own
// database there, the build runs this with --deploy (see netlify.toml).
import pg from 'pg';
import { runMigrations } from '../server/db/migrate.ts';
import { createPgDb } from '../server/db/pg.ts';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file.
}

if (process.argv.includes('--deploy')) {
  // Only the live site may change your database, never a preview build.
  const preview = process.env.CONTEXT !== undefined && process.env.CONTEXT !== 'production';
  if (!process.env.DATABASE_URL || preview) process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL first (in .env or the environment).');
  process.exit(1);
}

const db = createPgDb(new pg.Pool({ connectionString: process.env.DATABASE_URL }));
await runMigrations(db, console.log);
console.log('Database is up to date.');
await db.close();
