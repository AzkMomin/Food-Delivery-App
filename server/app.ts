// The API. It does not care where it runs: netlify/functions/api.mts runs it
// on Netlify, server/node.ts runs it on your computer or any other server.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { APP_HEADER } from '../shared/constants.ts';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import type { AppContext } from './context.ts';
import type { Db } from './db/types.ts';
import type { AppEnv } from './env.ts';
import { HttpError } from './lib/errors.ts';
import { loadUser } from './middleware/auth.ts';
import { noStore, requireAppHeader } from './middleware/security.ts';
import { adminRoutes } from './routes/admin.ts';
import { authRoutes } from './routes/auth.ts';
import { customerRoutes } from './routes/customer.ts';
import { ownerRoutes } from './routes/owner.ts';
import { partnerRoutes } from './routes/partner.ts';
import { publicRoutes } from './routes/public.ts';
import { pushRoutes } from './routes/push.ts';
import { riderFileRoutes } from './routes/riderFiles.ts';
import { riderRoutes } from './routes/rider.ts';
import { uploadRoutes } from './routes/uploads.ts';
import { ensureOwner } from './services/bootstrap.ts';

const limitBody = (maxSize: number) =>
  bodyLimit({
    maxSize,
    onError: () => {
      throw new HttpError(413, 'too_large', 'That request is too large.');
    },
  });
const jsonLimit = limitBody(100_000);
const settingsLimit = limitBody(250_000); // settings carry the long policy pages

export function createApp({ db, env }: { db: Db; env: AppEnv }) {
  const app = new Hono<AppContext>().basePath('/api');
  let ownerReady: Promise<void> | null = null;

  // The phone apps run from their own address (capacitor://localhost on iPhone,
  // https://localhost on Android) and sign in with a token, not a cookie.
  app.use(
    '*',
    cors({
      origin: ['capacitor://localhost', 'https://localhost', 'http://localhost'],
      allowHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', APP_HEADER],
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      maxAge: 86400,
    }),
  );
  app.use('*', noStore);
  app.use('*', async (c, next) => {
    c.set('db', db);
    c.set('env', env);
    c.set('ip', c.env?.ip || 'unknown');
    if (env.jwtSecret.length < 16) {
      throw new HttpError(500, 'server_misconfigured', 'Server setup is incomplete: set JWT_SECRET (16+ characters). See README.md.');
    }
    ownerReady ??= ensureOwner(db, env).catch((error) => {
      ownerReady = null; // try again on the next request
      throw error;
    });
    await ownerReady;
    await next();
  });
  app.use('*', requireAppHeader);
  app.use('*', (c, next) => {
    // Photos have their own, larger limit.
    if (c.req.path === '/api/uploads' || /^\/api\/rider-files\/\d+\/documents\//.test(c.req.path)) return next();
    return (c.req.path === '/api/owner/settings' ? settingsLimit : jsonLimit)(c, next);
  });
  app.use('*', loadUser);

  app.route('/auth', authRoutes);
  app.route('/me', customerRoutes);
  app.route('/push', pushRoutes);
  app.route('/partner', partnerRoutes);
  app.route('/rider', riderRoutes);
  app.route('/admin', adminRoutes);
  app.route('/owner', ownerRoutes);
  app.route('/uploads', uploadRoutes);
  app.route('/rider-files', riderFileRoutes);
  app.route('/', publicRoutes);

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Unknown API address.' } }, 404));

  app.onError((error, c) => {
    if (error instanceof HttpError) {
      return c.json({ error: { code: error.code, message: error.message, details: error.details } }, error.status);
    }
    if (error instanceof HTTPException) {
      return c.json({ error: { code: 'request_error', message: error.message } }, error.status);
    }
    // Anything else is a bug or an outage: log the details, show a friendly message.
    console.error(`[api] ${c.req.method} ${c.req.path} failed:`, error);
    const missingTables = (error as { code?: string }).code === '42P01';
    const message = missingTables
      ? 'The database tables are missing. Run the migrations (see README.md).'
      : 'Something went wrong on our side. Please try again.';
    return c.json(
      { error: { code: 'server_error', message, details: env.isProduction ? undefined : String(error) } },
      500,
    );
  });

  return app;
}
