// Applies the SQL files in netlify/database/migrations for every host except
// Netlify (Netlify applies them itself on each deploy).
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './types.ts';

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../netlify/database/migrations');

async function listMigrations(): Promise<{ name: string; file: string }[]> {
  const entries = await readdir(MIGRATIONS_DIR);
  const migrations = [];
  for (const entry of entries.sort()) {
    const full = path.join(MIGRATIONS_DIR, entry);
    if ((await stat(full)).isDirectory()) {
      migrations.push({ name: entry, file: path.join(full, 'migration.sql') });
    } else if (entry.endsWith('.sql')) {
      migrations.push({ name: entry.replace(/\.sql$/, ''), file: full });
    }
  }
  return migrations;
}

export async function runMigrations(db: Db, log: (message: string) => void = () => {}): Promise<void> {
  await db.exec('CREATE TABLE IF NOT EXISTS app_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const applied = new Set((await db.query<{ name: string }>('SELECT name FROM app_migrations')).map((row) => row.name));

  for (const migration of await listMigrations()) {
    if (applied.has(migration.name)) continue;
    const sql = await readFile(migration.file, 'utf8');
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query('INSERT INTO app_migrations (name) VALUES ($1)', [migration.name]);
    });
    log(`Applied migration ${migration.name}`);
  }
}
