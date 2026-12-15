import { z } from 'zod';
import { percentOf } from '../../shared/money.ts';
import type { Coupon } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import { zAmount, zId, zOptionalText } from '../lib/validate.ts';
import { iso } from './util.ts';

export interface CouponRow {
  id: number;
  code: string;
  description: string;
  kind: 'percent' | 'flat';
  value: number;
  max_discount: number | null;
  min_order: number;
  per_user_limit: number;
  total_limit: number | null;
  first_order_only: boolean;
  restaurant_id: number | null;
  starts_at: Date;
  ends_at: Date | null;
  is_active: boolean;
  times_used?: number;
}

export const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Codes use 3 to 20 letters or numbers'),
    description: zOptionalText('Description', 140),
    kind: z.enum(['percent', 'flat']),
    value: z.number().int().positive('Enter the discount value'),
    maxDiscount: zAmount.nullable().default(null),
    minOrder: zAmount.default(0),
    perUserLimit: z.number().int().min(1).max(1000).default(1),
    totalLimit: z.number().int().min(1).max(10_000_000).nullable().default(null),
    firstOrderOnly: z.boolean().default(false),
    restaurantId: zId.nullable().default(null),
    startsAt: z.iso.datetime({ offset: true }).nullable().default(null),
    endsAt: z.iso.datetime({ offset: true }).nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine((c) => c.kind !== 'percent' || c.value <= 100, { message: 'A percentage cannot be more than 100', path: ['value'] })
  .refine((c) => !c.startsAt || !c.endsAt || c.startsAt < c.endsAt, { message: 'The end date must be after the start date', path: ['endsAt'] });
export type CouponInput = z.output<typeof couponSchema>;

export function toCoupon(row: CouponRow): Coupon {
  return {
    id: row.id,
    code: row.code,
    description: row.description,
    kind: row.kind,
    value: row.value,
    maxDiscount: row.max_discount,
    minOrder: row.min_order,
    perUserLimit: row.per_user_limit,
    totalLimit: row.total_limit,
    firstOrderOnly: row.first_order_only,
    restaurantId: row.restaurant_id,
    startsAt: iso(row.starts_at)!,
    endsAt: iso(row.ends_at),
    isActive: row.is_active,
    ...(row.times_used === undefined ? {} : { timesUsed: row.times_used }),
  };
}

export type CouponResult = { code: string; discount: number; message: null } | { code: null; discount: 0; message: string };

const rejected = (message: string): CouponResult => ({ code: null, discount: 0, message });

interface CouponContext {
  subtotal: number;
  restaurantId: number;
  customerId: number;
  /** Lock the coupon while placing an order so usage limits cannot be exceeded. */
  lock?: boolean;
}

export async function applyCoupon(db: Queryable, rawCode: string, context: CouponContext): Promise<CouponResult> {
  const code = rawCode.trim().toUpperCase();
  const [coupon] = await db.query<CouponRow>(
    `SELECT * FROM coupons WHERE code = $1 AND is_active AND starts_at <= now() AND (ends_at IS NULL OR ends_at >= now())
     ${context.lock ? 'FOR UPDATE' : ''}`,
    [code],
  );
  if (!coupon) return rejected('This coupon code is not valid or has expired.');
  if (coupon.restaurant_id && coupon.restaurant_id !== context.restaurantId) return rejected('This coupon is for another restaurant.');
  if (context.subtotal < coupon.min_order) {
    return rejected(`Add items worth ₹${Math.ceil((coupon.min_order - context.subtotal) / 100)} more to use ${code}.`);
  }

  const [usage] = await db.query<{ mine: number; total: number; orders: number }>(
    `SELECT
       COUNT(*) FILTER (WHERE customer_id = $2 AND coupon_code = $1)::int AS mine,
       COUNT(*) FILTER (WHERE coupon_code = $1)::int AS total,
       COUNT(*) FILTER (WHERE customer_id = $2)::int AS orders
     FROM orders
     WHERE status NOT IN ('cancelled', 'rejected') AND (coupon_code = $1 OR customer_id = $2)`,
    [code, context.customerId],
  );
  if (coupon.first_order_only && usage!.orders > 0) return rejected('This coupon is only for your first order.');
  if (usage!.mine >= coupon.per_user_limit) return rejected('You have already used this coupon.');
  if (coupon.total_limit !== null && usage!.total >= coupon.total_limit) return rejected('This coupon has been fully claimed.');

  let discount = coupon.kind === 'percent' ? percentOf(context.subtotal, coupon.value) : coupon.value;
  if (coupon.max_discount !== null) discount = Math.min(discount, coupon.max_discount);
  return { code, discount: Math.min(discount, context.subtotal), message: null };
}

export async function saveCoupon(db: Queryable, input: CouponInput, id?: number): Promise<Coupon | null> {
  const values = [
    input.code,
    input.description,
    input.kind,
    input.value,
    input.maxDiscount,
    input.minOrder,
    input.perUserLimit,
    input.totalLimit,
    input.firstOrderOnly,
    input.restaurantId,
    input.startsAt,
    input.endsAt,
    input.isActive,
  ];
  const [row] = id
    ? await db.query<CouponRow>(
        `UPDATE coupons SET code=$1, description=$2, kind=$3, value=$4, max_discount=$5, min_order=$6, per_user_limit=$7,
           total_limit=$8, first_order_only=$9, restaurant_id=$10, starts_at=COALESCE($11::timestamptz, starts_at), ends_at=$12, is_active=$13
         WHERE id = $14 RETURNING *`,
        [...values, id],
      )
    : await db.query<CouponRow>(
        `INSERT INTO coupons (code, description, kind, value, max_discount, min_order, per_user_limit, total_limit,
           first_order_only, restaurant_id, starts_at, ends_at, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::timestamptz, now()),$12,$13)
         ON CONFLICT (code) DO NOTHING RETURNING *`,
        values,
      );
  return row ? toCoupon(row) : null;
}
