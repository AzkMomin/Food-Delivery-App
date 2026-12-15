// "npm run password:reset -- you@example.com": sets a new password for one account.
// Use it if an owner is locked out. Works on DATABASE_URL, or on the local database
// when DATABASE_URL is empty (stop "npm run dev" first in that case).
import { createInterface } from 'node:readline/promises';
import pg from 'pg';
import { createPgDb } from '../server/db/pg.ts';
import { zPassword } from '../server/lib/validate.ts';
import { findUserByEmail, setPassword } from '../server/services/users.ts';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file.
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const email = process.argv[2]?.trim().toLowerCase();
if (!email) fail('Add the email address: npm run password:reset -- you@example.com');

const url = process.env.DATABASE_URL;
const db = url ? createPgDb(new pg.Pool({ connectionString: url })) : await (await import('../server/db/pglite.ts')).createPgliteDb('.data/db');

const user = await findUserByEmail(db, email);
if (!user) fail(`No account uses ${email}.`);

const prompt = createInterface({ input: process.stdin, output: process.stdout });
const password = zPassword.safeParse(await prompt.question(`New password for ${user.name} (${user.role}): `));
prompt.close();
if (!password.success) fail(password.error.issues[0]!.message);

await setPassword(db, user.id, password.data);
console.log('\nPassword changed. Sign in with the new password.');
await db.close();
