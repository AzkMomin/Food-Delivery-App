import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { APP_HEADER, APP_KINDS, type AppKind, type Role } from '../../shared/constants.ts';
import type { AppContext, AuthUser } from '../context.ts';
import { isDemoEmail } from '../lib/demo.ts';
import { forbidden, HttpError, unauthorized } from '../lib/errors.ts';
import { createSessionToken, readSessionToken, SESSION_COOKIE, SESSION_SECONDS } from '../lib/tokens.ts';
import { findUserById } from '../services/users.ts';

function isHttps(c: Context): boolean {
  return new URL(c.req.url).protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https';
}

/** Which phone app sent the request, or null for the website. */
export function appKind(c: Context<AppContext>): AppKind | null {
  const value = c.req.header(APP_HEADER)?.toLowerCase();
  return APP_KINDS.includes(value as AppKind) ? (value as AppKind) : null;
}

/**
 * The website on an iPhone or iPad. There is no iPhone Rider app yet, so riders on
 * iPhones use the website. (iPads report a Mac browser, so the page says so itself.)
 */
export function isIosWeb(c: Context<AppContext>): boolean {
  return c.req.header('x-client-os') === 'ios' || /iPhone|iPad|iPod/.test(c.req.header('user-agent') ?? '');
}

/** Riders may use this request's surface: the Rider app, an iPhone browser, or any browser when the owner allows it. */
export async function riderMayWorkHere(c: Context<AppContext>, riderWebAccess: boolean): Promise<boolean> {
  return appKind(c) === 'rider' || riderWebAccess || isIosWeb(c);
}

/**
 * Starts a session. The website gets a cookie. The phone apps cannot use the
 * site's cookies, so they get the same signed token in the response instead,
 * to send back as "Authorization: Bearer ...".
 */
export async function startSession(c: Context<AppContext>, userId: number, tokenVersion: number): Promise<{ token?: string }> {
  const token = await createSessionToken(userId, tokenVersion, c.var.env.jwtSecret);
  if (appKind(c)) return { token };
  // httpOnly: page scripts cannot read it. SameSite=Lax: other sites cannot use it for actions.
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: isHttps(c), sameSite: 'Lax', path: '/', maxAge: SESSION_SECONDS });
  return {};
}

export function endSession(c: Context<AppContext>) {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

/** Reads the session (app token or website cookie) and attaches the signed-in user (or null). */
export const loadUser = createMiddleware<AppContext>(async (c, next) => {
  c.set('user', null);
  const bearer = c.req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const token = bearer ?? getCookie(c, SESSION_COOKIE);
  if (token) {
    const session = await readSessionToken(token, c.var.env.jwtSecret);
    const user = session ? await findUserById(c.var.db, session.userId) : null;
    const demoAllowed = !user || c.var.env.demoAccounts || !isDemoEmail(user.email);
    if (user && session && user.tokenVersion === session.tokenVersion && user.status !== 'disabled' && demoAllowed) {
      c.set('user', user);
    } else if (!bearer) {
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
