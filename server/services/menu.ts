import { z } from 'zod';
import { SPICE_LEVELS, type SpiceLevel } from '../../shared/constants.ts';
import type { MenuCategory, MenuItem, OptionGroup } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { zAmount, zId, zImageUrl, zOptionalText, zText } from '../lib/validate.ts';
import { findRestaurant } from './restaurants.ts';

export interface MenuItemRow {
  id: number;
  restaurant_id: number;
  category_id: number;
  name: string;
  description: string;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  is_bestseller: boolean;
  image_url: string;
  option_groups: OptionGroup[];
  position: number;
  spice: SpiceLevel | '';
}

const zKey = z.string().trim().min(1).max(40);

const optionGroupSchema = z
  .object({
    id: zKey,
    name: zText('Option group name', 60),
    min: z.number().int().min(0).max(20),
    max: z.number().int().min(1).max(20),
    isSize: z.boolean().optional(),
    choices: z
      .array(z.object({ id: zKey, name: zText('Choice name', 60), price: zAmount }))
      .min(1, 'Add at least one choice to each option group')
      .max(20),
  })
  .refine((g) => g.min <= g.max && g.min <= g.choices.length, {
    message: 'Check the minimum and maximum selections of each option group',
  })
  .refine((g) => new Set(g.choices.map((c) => c.id)).size === g.choices.length, { message: 'Choices must be unique' });

export const categorySchema = z.object({
  name: zText('Category name', 60),
  position: z.number().int().min(0).max(1000).default(0),
});

export const menuItemSchema = z.object({
  categoryId: zId,
  name: zText('Item name', 80),
  description: zOptionalText('Description', 300),
  price: zAmount,
  isVeg: z.boolean(),
  isAvailable: z.boolean().default(true),
  isBestseller: z.boolean().default(false),
  imageUrl: zImageUrl,
  /** How spicy the dish is; used for taste-based suggestions. */
  spice: z.enum(['', ...SPICE_LEVELS]).default(''),
  optionGroups: z
    .array(optionGroupSchema)
    .max(8, 'Up to 8 option groups per item')
    .default([])
    .refine((groups) => new Set(groups.map((g) => g.id)).size === groups.length, 'Option groups must be unique'),
});
export type MenuItemInput = z.output<typeof menuItemSchema>;

export function toMenuItem(row: MenuItemRow): MenuItem {
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    price: row.price,
    isVeg: row.is_veg,
    isAvailable: row.is_available,
    isBestseller: row.is_bestseller,
    imageUrl: row.image_url,
    optionGroups: row.option_groups,
    spice: row.spice ?? '',
  };
}

export async function getMenu(db: Queryable, restaurantId: number): Promise<MenuCategory[]> {
  const categories = await db.query<{ id: number; name: string; position: number }>(
    'SELECT id, name, position FROM menu_categories WHERE restaurant_id = $1 ORDER BY position, id',
    [restaurantId],
  );
  const items = await db.query<MenuItemRow>('SELECT * FROM menu_items WHERE restaurant_id = $1 ORDER BY position, id', [restaurantId]);
  return categories.map((category) => ({
    ...category,
    items: items.filter((item) => item.category_id === category.id).map(toMenuItem),
  }));
}

export async function createCategory(db: Queryable, restaurantId: number, input: z.output<typeof categorySchema>) {
  const [row] = await db.query<{ id: number }>(
    'INSERT INTO menu_categories (restaurant_id, name, position) VALUES ($1, $2, $3) RETURNING id',
    [restaurantId, input.name, input.position],
  );
  return row!;
}

export async function updateCategory(db: Queryable, restaurantId: number, categoryId: number, input: z.output<typeof categorySchema>) {
  const [row] = await db.query(
    'UPDATE menu_categories SET name = $3, position = $4 WHERE id = $1 AND restaurant_id = $2 RETURNING id',
    [categoryId, restaurantId, input.name, input.position],
  );
  if (!row) throw notFound('Category');
}

export async function deleteCategory(db: Queryable, restaurantId: number, categoryId: number) {
  const [used] = await db.query<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM menu_items WHERE category_id = $1 AND restaurant_id = $2',
    [categoryId, restaurantId],
  );
  if (used && used.count > 0) throw conflict('Delete or move the items in this category first.');
  const [row] = await db.query('DELETE FROM menu_categories WHERE id = $1 AND restaurant_id = $2 RETURNING id', [categoryId, restaurantId]);
  if (!row) throw notFound('Category');
}

async function checkItem(db: Queryable, restaurantId: number, input: MenuItemInput) {
  const [category] = await db.query('SELECT id FROM menu_categories WHERE id = $1 AND restaurant_id = $2', [input.categoryId, restaurantId]);
  if (!category) throw notFound('Category');
  const restaurant = await findRestaurant(db, restaurantId);
  if (restaurant.is_pure_veg && !input.isVeg) throw badRequest('This is a pure-veg restaurant, so items must be vegetarian.');
}

export async function createItem(db: Queryable, restaurantId: number, input: MenuItemInput): Promise<MenuItem> {
  await checkItem(db, restaurantId, input);
  const [row] = await db.query<MenuItemRow>(
    `INSERT INTO menu_items (restaurant_id, category_id, name, description, price, is_veg, is_available, is_bestseller, image_url, option_groups, spice)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11) RETURNING *`,
    [
      restaurantId,
      input.categoryId,
      input.name,
      input.description,
      input.price,
      input.isVeg,
      input.isAvailable,
      input.isBestseller,
      input.imageUrl,
      JSON.stringify(input.optionGroups),
      input.spice,
    ],
  );
  return toMenuItem(row!);
}

export async function updateItem(db: Queryable, restaurantId: number, itemId: number, input: MenuItemInput): Promise<MenuItem> {
  await checkItem(db, restaurantId, input);
  const [row] = await db.query<MenuItemRow>(
    `UPDATE menu_items SET category_id=$3, name=$4, description=$5, price=$6, is_veg=$7, is_available=$8, is_bestseller=$9,
       image_url=$10, option_groups=$11::jsonb, spice=$12
     WHERE id = $1 AND restaurant_id = $2 RETURNING *`,
    [
      itemId,
      restaurantId,
      input.categoryId,
      input.name,
      input.description,
      input.price,
      input.isVeg,
      input.isAvailable,
      input.isBestseller,
      input.imageUrl,
      JSON.stringify(input.optionGroups),
      input.spice,
    ],
  );
  if (!row) throw notFound('Menu item');
  return toMenuItem(row);
}

export async function setItemAvailability(db: Queryable, restaurantId: number, itemId: number, isAvailable: boolean) {
  const [row] = await db.query('UPDATE menu_items SET is_available = $3 WHERE id = $1 AND restaurant_id = $2 RETURNING id', [itemId, restaurantId, isAvailable]);
  if (!row) throw notFound('Menu item');
}

export async function deleteItem(db: Queryable, restaurantId: number, itemId: number) {
  const [row] = await db.query('DELETE FROM menu_items WHERE id = $1 AND restaurant_id = $2 RETURNING id', [itemId, restaurantId]);
  if (!row) throw notFound('Menu item');
}
