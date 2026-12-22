// Login codes: 4 digits, valid for 3 minutes, 5 tries each.
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { sign, verify } from 'hono/jwt';
import { OTP_MINUTES, OTP_RESEND_SECONDS, OTP_TRIES, type PhoneRole } from '../../shared/constants.ts';
import type { LoginCode } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import type { AppEnv } from '../env.ts';
import { HttpError } from '../lib/errors.ts';
import { sendOtpSms } from './sms.ts';
import type { UserRow } from './users.ts';
import { iso } from './util.ts';

const hash = (env: AppEnv, role: PhoneRole, phone: string, code: string) =>
  createHmac('sha256', env.jwtSecret).update(`otp:${role}:${phone}:${code}`).digest('hex');

/** Makes a new code (the previous one stops working) and sends it. */
export async function sendOtp(db: Queryable, env: AppEnv, role: PhoneRole, phone: string): Promise<void> {
  // Sent a moment ago (went back and typed the number again): that code still works.
  const [recent] = await db.query(
    'SELECT 1 FROM otp_codes WHERE role = $1 AND phone = $2 AND attempts = 0 AND created_at > now() - make_interval(secs => $3)',
    [role, phone, OTP_RESEND_SECONDS - 2],
  );
  if (recent) return;
  const code = String(randomInt(0, 10_000)).padStart(4, '0');
  await db.query(
    `INSERT INTO otp_codes (role, phone, code_hash, code_plain, expires_at) VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))
     ON CONFLICT (role, phone) DO UPDATE SET code_hash = EXCLUDED.code_hash, code_plain = EXCLUDED.code_plain, attempts = 0,
       created_at = now(), expires_at = EXCLUDED.expires_at`,
    [role, phone, hash(env, role, phone, code), env.sms ? null : code, OTP_MINUTES],
  );
  if (!env.sms) return;
  try {
    await sendOtpSms(env.sms, phone, code);
  } catch (error) {
    await db.query('DELETE FROM otp_codes WHERE role = $1 AND phone = $2', [role, phone]); // so "try again" sends at once
    throw error;
  }
}

/** Passes once for the right code; otherwise throws an error that says what is wrong. */
export async function checkOtp(db: Queryable, env: AppEnv, role: PhoneRole, phone: string, code: string): Promise<void> {
  // Counting the try first means many requests at once cannot get extra guesses.
  const [row] = await db.query<{ code_hash: string; attempts: number; expired: boolean }>(
    `UPDATE otp_codes SET attempts = attempts + 1 WHERE role = $1 AND phone = $2
     RETURNING code_hash, attempts, expires_at <= now() AS expired`,
    [role, phone],
  );
  if (!row || row.expired) throw new HttpError(400, 'otp_expired', 'This OTP has expired. Tap Resend OTP to get a new one.');
  if (row.attempts > OTP_TRIES) throw new HttpError(400, 'otp_locked', 'Too many wrong tries. Tap Resend OTP to get a new one.');
  const right = timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hash(env, role, phone, code)));
  if (!right) throw new HttpError(400, 'invalid_otp', 'Invalid OTP. Check the 4 digits and try again.');
  const [used] = await db.query('DELETE FROM otp_codes WHERE role = $1 AND phone = $2 AND code_hash = $3 RETURNING phone', [role, phone, row.code_hash]);
  if (!used) throw new HttpError(400, 'otp_expired', 'This OTP has expired. Tap Resend OTP to get a new one.');
}

/** The account for a number in one role: a working one before a disabled one, then the newest. */
export async function findUserByPhone(db: Queryable, role: PhoneRole, phone: string): Promise<UserRow | null> {
  const [row] = await db.query<UserRow>(
    `SELECT * FROM users WHERE role = $1 AND right(regexp_replace(phone, '\\D', '', 'g'), 10) = $2
     ORDER BY (status = 'disabled'), (status = 'pending'), id DESC LIMIT 1`,
    [role, phone],
  );
  return row ?? null;
}

// After the OTP, a new person gets a signed ticket that proves the number is theirs,
// and sends it back with their name and choices.
const TICKET_MINUTES = 60;

export const createSignupTicket = (env: AppEnv, role: PhoneRole, phone: string) =>
  sign({ kind: 'signup', role, phone, exp: Math.floor(Date.now() / 1000) + TICKET_MINUTES * 60 }, env.jwtSecret, 'HS256');

export async function readSignupTicket(env: AppEnv, ticket: string, role: PhoneRole): Promise<string> {
  try {
    const payload = await verify(ticket, env.jwtSecret, 'HS256');
    if (payload.kind === 'signup' && payload.role === role && typeof payload.phone === 'string') return payload.phone;
  } catch {
    // Expired or forged.
  }
  throw new HttpError(400, 'ticket_expired', 'Please enter your phone number again.');
}

/** Codes waiting to be used, for the owner. Empty once an SMS service is set up. */
export async function waitingCodes(db: Queryable): Promise<LoginCode[]> {
  const rows = await db.query<{ role: PhoneRole; phone: string; code_plain: string; name: string | null; expires_at: Date }>(
    `SELECT o.role, o.phone, o.code_plain, o.expires_at,
       (SELECT u.name FROM users u WHERE u.role = o.role AND right(regexp_replace(u.phone, '\\D', '', 'g'), 10) = o.phone ORDER BY u.id DESC LIMIT 1) AS name
     FROM otp_codes o WHERE o.code_plain IS NOT NULL AND o.expires_at > now() AND o.attempts < $1 ORDER BY o.created_at DESC LIMIT 50`,
    [OTP_TRIES],
  );
  return rows.map((r) => ({ role: r.role, phone: r.phone, code: r.code_plain, name: r.name, expiresAt: iso(r.expires_at)! }));
}
