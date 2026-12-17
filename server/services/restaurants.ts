import { z } from 'zod';
import type { RestaurantStatus, UserStatus } from '../../shared/constants.ts';
import type { ManagedRestaurant, MenuCategory, RestaurantDetail, RestaurantSummary } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import { HttpError, notFound } from '../lib/errors.ts';
import { zAmount, zImageUrl, zLat, zLng, zOptionalText, zPhone, zPincode, zText, zFssai } from '../lib/validate.ts';
import { getSettings, outsideServiceArea } from './settings.ts';
import { iso } from './util.ts';

export interface RestaurantRow {
  id: number;
  owner_user_id: number | null;
  name: string;
  slug: string;
  description: string;
  cuisines: string[];
  phone: string;
  address: string;
  city: string;
  pincode: string;
  fssai_number: string;
  lat: number | null;
  lng: number | null;
  image_url: string;
  offer_text: string;
  cost_for_two: number;
  delivery_minutes: number;
  min_order: number;
  is_pure_veg: boolean;
  is_open: boolean;
  status: RestaurantStatus;
  commission_percent: number | null;
  rating_avg: number;
  rating_count: number;
  created_at: Date;
}

export const restaurantSchema = z.object({
  name: zText('Restaurant name', 80),
  description: zOptionalText('Description', 400),
  cuisines: z.array(zText('Cuisine', 30)).min(1, 'Add at least one cuisine').max(6, 'Choose up to 6 cuisines'),
  phone: zPhone,
  address: zText('Address', 200),
  city: zText('City', 60),
  pincode: zPincode,
  fssaiNumber: zFssai,
  lat: zLat,
  lng: zLng,
  imageUrl: zImageUrl,
  offerText: zOptionalText('Offer text', 60),
  costForTwo: zAmount,
  deliveryMinutes: z.number().int().min(10, 'Delivery time must be at least 10 minutes').max(120),
  minOrder: zAmount,
  isPureVeg: z.boolean(),
});
export type RestaurantInput = z.output<typeof restaurantSchema>;

export function toSummary(row: RestaurantRow): RestaurantSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    cuisines: row.cuisines,
    address: row.address,
    city: row.city,
    imageUrl: row.image_url,
    offerText: row.offer_text,
    ratingAvg: Math.round(row.rating_avg * 10) / 10,
    ratingCount: row.rating_count,
    deliveryMinutes: row.delivery_minutes,
    costForTwo: row.cost_for_two,
    minOrder: row.min_order,
    isOpen: row.is_open,
    isPureVeg: row.is_pure_veg,
  };
}

export function toDetail(row: RestaurantRow, categories: MenuCategory[]): RestaurantDetail {
  return { ...toSummary(row), phone: row.phone, pincode: row.pincode, fssaiNumber: row.fssai_number, lat: row.lat, lng: row.lng, categories };
}

export type ManagedRow = RestaurantRow & {
  partner_name: string | null;
  partner_email: string | null;
  partner_phone: string | null;
  partner_status: UserStatus | null;
};

export const MANAGED_SELECT = `
  SELECT r.*, u.name AS partner_name, u.email AS partner_email, u.phone AS partner_phone, u.status AS partner_status
  FROM restaurants r LEFT JOIN users u ON u.id = r.owner_user_id`;

export function toManaged(row: ManagedRow, includeCommission: boolean): ManagedRestaurant {
  return {
    ...toSummary(row),
    phone: row.phone,
    pincode: row.pincode,
    fssaiNumber: row.fssai_number,
    lat: row.lat,
    lng: row.lng,
    status: row.status,
    ...(includeCommission ? { commissionPercent: row.commission_percent } : {}),
    partner: row.owner_user_id
      ? { id: row.owner_user_id, name: row.partner_name!, email: row.partner_email!, phone: row.partner_phone!, status: row.partner_status! }
      : null,
    createdAt: iso(row.created_at)!,
  };
}

export async function findRestaurant(db: Queryable, id: number): Promise<RestaurantRow> {
  const [row] = await db.query<RestaurantRow>('SELECT * FROM restaurants WHERE id = $1', [id]);
  if (!row) throw notFound('Restaurant');
  return row;
}

async function uniqueSlug(db: Queryable, name: string): Promise<string> {
  const base =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'restaurant';
  // A slug made only of digits would be mistaken for an id.
  const safe = /^\d+$/.test(base) ? `r-${base}` : base;
  const taken = new Set(
    (await db.query<{ slug: string }>('SELECT slug FROM restaurants WHERE slug = $1 OR slug LIKE $2', [safe, `${safe}-%`])).map((r) => r.slug),
  );
  if (!taken.has(safe)) return safe;
  let n = 2;
  while (taken.has(`${safe}-${n}`)) n += 1;
  return `${safe}-${n}`;
}

function columnValues(input: RestaurantInput) {
  return [
    input.name,
    input.description,
    input.cuisines,
    input.phone,
    input.address,
    input.city,
    input.pincode,
    input.lat,
    input.lng,
    input.imageUrl,
    input.offerText,
    input.costForTwo,
    input.deliveryMinutes,
    input.minOrder,
    input.isPureVeg,
    input.fssaiNumber,
  ];
}

/** Restaurants must be inside the delivery area (Owner > Settings > Delivery area). */
async function assertInServiceArea(db: Queryable, input: RestaurantInput) {
  const problem = outsideServiceArea(await getSettings(db), input, 'This restaurant');
  if (problem) throw new HttpError(400, 'validation_failed', problem, [{ field: 'lat', message: problem }]);
}

export async function createRestaurant(
  db: Queryable,
  input: RestaurantInput,
  options: { ownerUserId: number | null; status: RestaurantStatus },
): Promise<RestaurantRow> {
  await assertInServiceArea(db, input);
  const slug = await uniqueSlug(db, input.name);
  const [row] = await db.query<RestaurantRow>(
    `INSERT INTO restaurants (name, description, cuisines, phone, address, city, pincode, lat, lng, image_url,
       offer_text, cost_for_two, delivery_minutes, min_order, is_pure_veg, fssai_number, slug, owner_user_id, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     RETURNING *`,
    [...columnValues(input), slug, options.ownerUserId, options.status],
  );
  return row!;
}

export async function updateRestaurant(db: Queryable, id: number, input: RestaurantInput): Promise<RestaurantRow> {
  await assertInServiceArea(db, input);
  const [row] = await db.query<RestaurantRow>(
    `UPDATE restaurants SET name=$1, description=$2, cuisines=$3, phone=$4, address=$5, city=$6, pincode=$7, lat=$8, lng=$9,
       image_url=$10, offer_text=$11, cost_for_two=$12, delivery_minutes=$13, min_order=$14, is_pure_veg=$15, fssai_number=$16
     WHERE id = $17 RETURNING *`,
    [...columnValues(input), id],
  );
  if (!row) throw notFound('Restaurant');
  return row;
}
