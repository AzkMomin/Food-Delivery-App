import type { Context } from 'hono';
import { z } from 'zod';
import { DIETS, LIMITS, TASTE_IDS } from '../../shared/constants.ts';
import { badRequest, HttpError, notFound } from './errors.ts';

function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
  throw new HttpError(400, 'validation_failed', details[0]?.message ?? 'Please check the form.', details);
}

export async function readJson<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw badRequest('The request body must be JSON.');
  }
  return parse(schema, body);
}

export function readQuery<S extends z.ZodType>(c: Context, schema: S): z.output<S> {
  return parse(schema, c.req.query());
}

const MAX_INT = 2_147_483_647;

export function idParam(c: Context, name = 'id'): number {
  const value = Number(c.req.param(name));
  if (!Number.isInteger(value) || value <= 0 || value > MAX_INT) throw notFound();
  return value;
}

// ---------- Reusable field rules ----------

export const zId = z.number().int().positive().max(MAX_INT);

export const zText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long (max ${max} characters)`);

export const zOptionalText = (label: string, max: number) =>
  z.string().trim().max(max, `${label} is too long (max ${max} characters)`).default('');

/** India's food licence number: 14 digits, or empty. Spaces are ignored. */
export const zFssai = z
  .string()
  .transform((value) => value.replace(/\s+/g, ''))
  .pipe(z.string().regex(/^(\d{14})?$/, 'An FSSAI licence number has 14 digits'))
  .default('');

export const zName = z.string().trim().min(2, 'Enter a full name').max(60, 'Name is too long');

export const zEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(120, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));

export const zPhone = z
  .string()
  .transform((value) => value.replace(/[\s()-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{10,13}$/, 'Enter a valid 10-digit phone number'));

/** An Indian mobile number, however it is typed. Gives the 10 digits. */
export const zMobile = z
  .string()
  .transform((value) => value.replace(/\D/g, '').replace(/^(?:0|91)(?=\d{10}$)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'));

export const zDiet = z.array(z.enum(DIETS)).min(1, 'Choose veg, non-veg or both').max(2);
export const zTastes = z.array(z.enum(TASTE_IDS)).max(TASTE_IDS.length).default([]);

export const zPassword = z
  .string()
  .min(LIMITS.passwordMin, `Password must be at least ${LIMITS.passwordMin} characters`)
  .max(LIMITS.passwordMax, `Password must be at most ${LIMITS.passwordMax} characters`);

export const zPincode = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');

export const zAmount = z.number().int('Enter a valid amount').min(0, 'Amount cannot be negative').max(100_000_000, 'Amount is too large');

export const zLat = z.number().min(-90).max(90).nullable().default(null);
export const zLng = z.number().min(-180).max(180).nullable().default(null);

export const zImageUrl = z
  .string()
  .trim()
  .max(600, 'Image link is too long')
  .refine((value) => value === '' || value.startsWith('/api/images/') || value.startsWith('https://'), 'Upload a photo or use an https:// image link')
  .default('');

export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-01-31');

export const rangeQuery = z.object({
  from: zDate.optional(),
  to: zDate.optional(),
  days: z.coerce.number().int().min(1).max(366).optional(),
});

/** ?day=2026-12-27; empty means today. */
export const dayQuery = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date such as 2026-12-27').refine((d) => !Number.isNaN(Date.parse(d)), 'Use a real date').optional() });
