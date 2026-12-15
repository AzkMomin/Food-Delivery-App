import { createMiddleware } from 'hono/factory';
import type { AppContext } from '../context.ts';
import { forbidden } from '../lib/errors.ts';

/**
 * Changes must carry an X-Requested-With header. Browsers do not let other
 * websites add it, which protects signed-in users from forged requests.
 */
export const requireAppHeader = createMiddleware<AppContext>(async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !c.req.header('x-requested-with')) {
    throw forbidden('This request did not come from the app.');
  }
  await next();
});

export const noStore = createMiddleware<AppContext>(async (c, next) => {
  await next();
  if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
});
