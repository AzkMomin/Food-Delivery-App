// Menu editing is shared by restaurant partners and admins.
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import type { AppContext } from '../context.ts';
import { idParam, readJson } from '../lib/validate.ts';
import {
  categorySchema,
  createCategory,
  createItem,
  deleteCategory,
  deleteItem,
  getMenu,
  menuItemSchema,
  setItemAvailability,
  updateCategory,
  updateItem,
} from '../services/menu.ts';

export function addMenuRoutes(app: Hono<AppContext>, prefix: string, restaurantIdOf: (c: Context<AppContext>) => Promise<number>) {
  app.get(`${prefix}/menu`, async (c) => c.json({ categories: await getMenu(c.var.db, await restaurantIdOf(c)) }));

  app.post(`${prefix}/categories`, async (c) => {
    const id = await restaurantIdOf(c);
    const category = await createCategory(c.var.db, id, await readJson(c, categorySchema));
    return c.json({ id: category.id }, 201);
  });

  app.put(`${prefix}/categories/:categoryId`, async (c) => {
    const id = await restaurantIdOf(c);
    await updateCategory(c.var.db, id, idParam(c, 'categoryId'), await readJson(c, categorySchema));
    return c.json({ ok: true });
  });

  app.delete(`${prefix}/categories/:categoryId`, async (c) => {
    await deleteCategory(c.var.db, await restaurantIdOf(c), idParam(c, 'categoryId'));
    return c.json({ ok: true });
  });

  app.post(`${prefix}/items`, async (c) => {
    const id = await restaurantIdOf(c);
    const item = await createItem(c.var.db, id, await readJson(c, menuItemSchema));
    return c.json({ item }, 201);
  });

  app.put(`${prefix}/items/:itemId`, async (c) => {
    const id = await restaurantIdOf(c);
    const item = await updateItem(c.var.db, id, idParam(c, 'itemId'), await readJson(c, menuItemSchema));
    return c.json({ item });
  });

  app.patch(`${prefix}/items/:itemId/availability`, async (c) => {
    const id = await restaurantIdOf(c);
    const { isAvailable } = await readJson(c, z.object({ isAvailable: z.boolean() }));
    await setItemAvailability(c.var.db, id, idParam(c, 'itemId'), isAvailable);
    return c.json({ ok: true });
  });

  app.delete(`${prefix}/items/:itemId`, async (c) => {
    await deleteItem(c.var.db, await restaurantIdOf(c), idParam(c, 'itemId'));
    return c.json({ ok: true });
  });
}
