// Restaurant partners: their restaurant, menu, incoming orders and earnings.
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { ACTIVE_ORDER_STATUSES, ORDER_STATUSES } from '../../shared/constants.ts';
import type { AppContext } from '../context.ts';
import { notFound } from '../lib/errors.ts';
import { idParam, rangeQuery, readJson, readQuery, zOptionalText } from '../lib/validate.ts';
import { currentUser, requireRole } from '../middleware/auth.ts';
import { changeOrderStatus, getOrderDetail, listOrders, type Viewer } from '../services/orders.ts';
import { notifyCustomer, ringRider } from '../services/orderNotices.ts';
import { partnerSalesReport, resolveRange } from '../services/reports.ts';
import { MANAGED_SELECT, restaurantSchema, toManaged, updateRestaurant, type ManagedRow } from '../services/restaurants.ts';
import { getSettings } from '../services/settings.ts';
import { addMenuRoutes } from './menuRoutes.ts';

export const partnerRoutes = new Hono<AppContext>();

// New partners can set up their menu while they wait for approval...
partnerRoutes.use('*', requireRole('restaurant', { allowPending: true }));
// ...but orders and earnings are only for approved partners.
partnerRoutes.use('/orders', requireRole('restaurant'));
partnerRoutes.use('/orders/*', requireRole('restaurant'));
partnerRoutes.use('/sales', requireRole('restaurant'));

async function myRestaurant(c: Context<AppContext>): Promise<ManagedRow> {
  const [row] = await c.var.db.query<ManagedRow>(`${MANAGED_SELECT} WHERE r.owner_user_id = $1`, [currentUser(c).id]);
  if (!row) throw notFound('Your restaurant');
  return row;
}

const viewer = async (c: Context<AppContext>): Promise<Viewer> => ({
  id: currentUser(c).id,
  role: 'restaurant',
  restaurantId: (await myRestaurant(c)).id,
});

async function restaurantResponse(c: Context<AppContext>) {
  const row = await myRestaurant(c);
  const settings = await getSettings(c.var.db);
  return c.json({ restaurant: toManaged(row, false), commissionRate: row.commission_percent ?? settings.defaultCommissionPercent });
}

partnerRoutes.get('/restaurant', restaurantResponse);

partnerRoutes.put('/restaurant', async (c) => {
  const restaurant = await myRestaurant(c);
  await updateRestaurant(c.var.db, restaurant.id, await readJson(c, restaurantSchema));
  return restaurantResponse(c);
});

partnerRoutes.patch('/restaurant/open', async (c) => {
  const restaurant = await myRestaurant(c);
  const { isOpen } = await readJson(c, z.object({ isOpen: z.boolean() }));
  await c.var.db.query('UPDATE restaurants SET is_open = $2 WHERE id = $1', [restaurant.id, isOpen]);
  return restaurantResponse(c);
});

addMenuRoutes(partnerRoutes, '', async (c) => (await myRestaurant(c)).id);

partnerRoutes.get('/orders', async (c) => {
  const { scope, page } = readQuery(
    c,
    z.object({ scope: z.enum(['active', 'history']).default('active'), page: z.coerce.number().int().min(1).max(10_000).default(1) }),
  );
  const me = await viewer(c);
  const statuses = scope === 'active' ? ACTIVE_ORDER_STATUSES : ORDER_STATUSES.filter((s) => !ACTIVE_ORDER_STATUSES.includes(s));
  const result = await listOrders(c.var.db, {
    where: 'o.restaurant_id = $1 AND o.approved_at IS NOT NULL AND o.status = ANY($2::text[])',
    params: [me.restaurantId, statuses],
    limit: scope === 'active' ? 100 : 30,
    offset: scope === 'active' ? 0 : (page - 1) * 30,
    amount: 'subtotal',
  });
  // The kitchen needs item options and cooking notes for every live order.
  const details = scope === 'active' ? await Promise.all(result.items.map((o) => getOrderDetail(c.var.db, o.id, me))) : [];
  return c.json({ ...result, details });
});

partnerRoutes.get('/orders/:id', async (c) => c.json({ order: await getOrderDetail(c.var.db, idParam(c), await viewer(c)) }));

partnerRoutes.post('/orders/:id/status', async (c) => {
  const me = await viewer(c);
  const orderId = idParam(c);
  const { status, reason } = await readJson(
    c,
    z.object({ status: z.enum(['accepted', 'preparing', 'ready', 'rejected', 'cancelled']), reason: zOptionalText('Reason', 200) }),
  );
  await changeOrderStatus(c.var.db, {
    orderId,
    to: status,
    viewer: me,
    reason,
  });
  if (status === 'accepted') await notifyCustomer(c.var.db, c.var.env, orderId, 'accepted');
  if (status === 'rejected' || status === 'cancelled') await notifyCustomer(c.var.db, c.var.env, orderId, 'cancelled');
  if (status === 'ready') await ringRider(c.var.db, c.var.env, orderId, 'ready');
  return c.json({ order: await getOrderDetail(c.var.db, orderId, me) });
});

/** The restaurant hands the food over: with the rider's code, or just a tap for cash orders. */
partnerRoutes.post('/orders/:id/handover', async (c) => {
  const me = await viewer(c);
  const orderId = idParam(c);
  const { code } = await readJson(
    c,
    z.object({
      code: z
        .string()
        .trim()
        .regex(/^\d{4}$/, "Enter the rider's 4-digit code")
        .optional(),
    }),
  );
  await changeOrderStatus(c.var.db, {
    orderId,
    to: 'picked_up',
    viewer: me,
    code,
  });
  await notifyCustomer(c.var.db, c.var.env, orderId, 'picked_up');
  return c.json({ order: await getOrderDetail(c.var.db, orderId, me) });
});

partnerRoutes.get('/sales', async (c) => {
  const restaurant = await myRestaurant(c);
  const period = readQuery(c, rangeQuery);
  const settings = await getSettings(c.var.db);
  const range = await resolveRange(c.var.db, settings.timezone, period);
  return c.json({ report: await partnerSalesReport(c.var.db, restaurant.id, settings, range) });
});
