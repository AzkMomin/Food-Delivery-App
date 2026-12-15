import type { Db } from '../db/types.ts';
import type { AppEnv } from '../env.ts';
import { createUser, findUserByEmail } from './users.ts';

/** Creates the first owner from OWNER_EMAIL / OWNER_PASSWORD when no owner exists. */
export async function ensureOwner(db: Db, env: AppEnv): Promise<void> {
  const owner = env.bootstrapOwner;
  if (!owner) return;
  const [existing] = await db.query("SELECT id FROM users WHERE role = 'owner' LIMIT 1");
  if (existing) return;
  if (owner.password.length < 8) {
    console.warn('[setup] OWNER_PASSWORD must be at least 8 characters. Owner not created.');
    return;
  }
  if (await findUserByEmail(db, owner.email)) {
    console.warn('[setup] OWNER_EMAIL already belongs to another account. Use a different email.');
    return;
  }
  await createUser(db, { name: owner.name, email: owner.email, phone: '', password: owner.password, role: 'owner' });
  console.log(`[setup] Created the first owner account: ${owner.email}`);
}
