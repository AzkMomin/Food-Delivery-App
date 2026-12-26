// Browser notifications: customers (order updates, meal times), restaurants (new orders), riders, and staff (approvals).
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppContext } from '../context.ts';
import { readJson } from '../lib/validate.ts';
import { currentUser, requireRole } from '../middleware/auth.ts';
import { deleteSubscription, saveSubscription } from '../services/push.ts';

export const pushRoutes = new Hono<AppContext>();
pushRoutes.use('*', requireRole(['customer', 'restaurant', 'rider', 'admin', 'owner']));

const pushSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(200),
    auth: z.string().min(4).max(100),
  }),
});

/** This browser agreed to show notifications. */
pushRoutes.post('/', async (c) => {
  await saveSubscription(c.var.db, currentUser(c).id, await readJson(c, pushSchema));
  return c.json({ ok: true });
});

pushRoutes.delete('/', async (c) => {
  const { endpoint } = await readJson(c, z.object({ endpoint: z.string().max(1000) }));
  await deleteSubscription(c.var.db, currentUser(c).id, endpoint);
  return c.json({ ok: true });
});
