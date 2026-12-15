import { sign, verify } from 'hono/jwt';

export const SESSION_COOKIE = 'session';
export const SESSION_SECONDS = 30 * 24 * 60 * 60;

export async function createSessionToken(userId: number, tokenVersion: number, secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return sign({ sub: String(userId), tv: tokenVersion, iat: now, exp: now + SESSION_SECONDS }, secret, 'HS256');
}

/** Returns null for a missing, forged or expired token. */
export async function readSessionToken(token: string, secret: string) {
  try {
    const payload = await verify(token, secret, 'HS256');
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || typeof payload.tv !== 'number') return null;
    return { userId, tokenVersion: payload.tv };
  } catch {
    return null;
  }
}
