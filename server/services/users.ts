import type { Language, Role, UserStatus } from '../../shared/constants.ts';
import type { SessionUser, User } from '../../shared/types.ts';
import type { AuthUser } from '../context.ts';
import type { Queryable } from '../db/types.ts';
import { conflict } from '../lib/errors.ts';
import { hashPassword } from '../lib/password.ts';
import { iso } from './util.ts';

export interface UserRow {
  id: number;
  name: string;
  email: string | null;
  phone: string;
  password_hash: string;
  role: Role;
  status: UserStatus;
  token_version: number;
  language: Language;
  created_at: Date;
}

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? '',
    phone: row.phone,
    role: row.role,
    status: row.status,
    language: row.language,
    hasPassword: row.password_hash !== '',
    createdAt: iso(row.created_at)!,
  };
}

export async function findUserById(db: Queryable, id: number): Promise<AuthUser | null> {
  const [row] = await db.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
  return row ? { ...toUser(row), tokenVersion: row.token_version } : null;
}

export async function findUserByEmail(db: Queryable, email: string): Promise<UserRow | null> {
  const [row] = await db.query<UserRow>('SELECT * FROM users WHERE lower(email) = lower($1)', [email]);
  return row ?? null;
}

export interface NewUser {
  name: string;
  /** Staff only. People who log in with a phone number may have none. */
  email?: string;
  phone: string;
  password?: string;
  role: Role;
  status?: UserStatus;
  language?: Language;
}

export async function createUser(db: Queryable, input: NewUser): Promise<UserRow> {
  const passwordHash = input.password ? await hashPassword(input.password) : '';
  const [row] = await db.query<UserRow>(
    `INSERT INTO users (name, email, phone, password_hash, role, status, language)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT DO NOTHING
     RETURNING *`,
    [input.name, input.email?.toLowerCase() ?? null, input.phone, passwordHash, input.role, input.status ?? 'active', input.language ?? 'en'],
  );
  if (!row) throw conflict('An account with this email already exists.', 'email_taken');
  return row;
}

/** Sets a new password and signs the user out everywhere else. Returns the new token version. */
export async function setPassword(db: Queryable, userId: number, password: string): Promise<number> {
  const passwordHash = await hashPassword(password);
  const [row] = await db.query<{ token_version: number }>(
    'UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE id = $1 RETURNING token_version',
    [userId, passwordHash],
  );
  return row!.token_version;
}

export async function toSessionUser(db: Queryable, user: User): Promise<SessionUser> {
  let restaurantId: number | null = null;
  if (user.role === 'restaurant') {
    const [row] = await db.query<{ id: number }>('SELECT id FROM restaurants WHERE owner_user_id = $1', [user.id]);
    restaurantId = row?.id ?? null;
  }
  const { id, name, email, phone, role, status, language, hasPassword, createdAt } = user;
  return { id, name, email, phone, role, status, language, hasPassword, createdAt, restaurantId };
}
