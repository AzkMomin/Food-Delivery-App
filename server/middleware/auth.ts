import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { Role } from '../../shared/constants.ts';
import type { AppContext, AuthUser } from '../context.ts';
import { isDemoEmail } from '../lib/demo.ts';
import { forbidden, HttpError, unauthorized } from '../lib/errors.ts';
import { createSessionToken, readSessionToken, SESSION_COOKIE, SESSION_SECONDS } from '../lib/tokens.ts';
import { findUserById } from '../services/users.ts';

function isHttps(c: Context): boolean {
  return new URL(c.req.url).protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https';
}

export async function startSession(c: Context<AppContext>, userId: number, tokenVersion: number) {
  const token = await createSessionToken(userId, tokenVersion, c.var.env.jwtSecret);
  // httpOnly: page scripts cannot read it. SameSite=Lax: other sites cannot use it for actions.
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: isHttps(c), sameSite: 'Lax', path: '/', maxAge: SESSION_SECONDS });
}

export function endSession(c: Context<AppContext>) {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

/** Reads the session cookie and attaches the signed-in user (or null). */
export const loadUser = createMiddleware<AppContext>(async (c, next) => {
  c.set('user', null);
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const session = await readSessionToken(token, c.var.env.jwtSecret);
    const user = session ? await findUserById(c.var.db, session.userId) : null;
    const demoAllowed = !user || c.var.env.demoAccounts || !isDemoEmail(user.email);
    if (user && session && user.tokenVersion === session.tokenVersion && user.status !== 'disabled' && demoAllowed) {
      c.set('user', user);
    } else {
      endSession(c);
    }
  }
  await next();
});

export function currentUser(c: Context<AppContext>): AuthUser {
  const user = c.var.user;
  if (!user) throw unauthorized();
  return user;
}

/**
 * Blocks everyone except users with one of the given roles. Accounts waiting
 * for approval are blocked too, unless `allowPending` is set.
 */
export function requireRole(roles: Role | Role[], options: { allowPending?: boolean } = {}) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  return createMiddleware<AppContext>(async (c, next) => {
    const user = currentUser(c);
    if (!allowed.includes(user.role)) throw forbidden();
    if (user.status === 'pending' && !options.allowPending) {
      throw new HttpError(403, 'account_pending', 'Your account is waiting for approval.');
    }
    await next();
  });
}

/**
 * Demo mode guard for live sites. Anyone can log in with the demo accounts, so
 * there they may only change other demo accounts, never a real person's account.
 * (On your own computer demo staff can do everything, for testing.)
 */
export function assertMayChangeAccount(c: Context<AppContext>, target: { email: string }) {
  if (c.var.env.isProduction && isDemoEmail(currentUser(c).email) && !isDemoEmail(target.email)) {
    throw forbidden('Demo accounts can only change demo accounts.');
  }
}

/** Demo accounts cannot create accounts, so nothing they make outlives demo mode. */
export function assertMayCreateAccounts(c: Context<AppContext>) {
  if (c.var.env.isProduction && isDemoEmail(currentUser(c).email)) throw forbidden('Demo accounts cannot create new accounts.');
}
