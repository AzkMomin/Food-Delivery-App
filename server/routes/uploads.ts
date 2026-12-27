import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { LIMITS } from '../../shared/constants.ts';
import type { AppContext } from '../context.ts';
import { badRequest, forbidden, HttpError } from '../lib/errors.ts';
import { detectImageType } from '../lib/imageType.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { currentUser } from '../middleware/auth.ts';

export const uploadRoutes = new Hono<AppContext>();

uploadRoutes.post(
  '/',
  bodyLimit({
    maxSize: LIMITS.maxUploadBytes,
    onError: () => {
      throw new HttpError(413, 'too_large', 'The photo is too large. Please choose a smaller one.');
    },
  }),
  async (c) => {
    const user = currentUser(c);
    // Restaurants (dishes) and riders (their own picture) may add photos while waiting for approval.
    if (!['restaurant', 'rider', 'admin', 'owner'].includes(user.role)) throw forbidden();
    await rateLimit(c.var.db, `upload:${user.id}`, 120, 3600);

    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const type = detectImageType(bytes);
    if (!type) throw badRequest('Please upload a JPG, PNG or WebP photo.');
    const [row] = await c.var.db.query<{ id: number }>(
      'INSERT INTO images (uploaded_by, content_type, data, size) VALUES ($1, $2, $3, $4) RETURNING id',
      [user.id, type, Buffer.from(bytes), bytes.length],
    );
    return c.json({ url: `/api/images/${row!.id}` }, 201);
  },
);
