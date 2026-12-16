import { z } from 'zod';
import type { PublicSettings, Settings } from '../../shared/types.ts';
import { TEST_APK } from '../../shared/constants.ts';
import type { Queryable } from '../db/types.ts';
import { zAmount, zEmail, zPhone, zText, zPincode } from '../lib/validate.ts';

// Defaults for a new installation. Owners change these from Owner > Settings.
export const DEFAULT_SETTINGS: Settings = {
  appName: 'Dabbago',
  tagline: 'Good food, at your door',
  supportPhone: '',
  supportEmail: '',
  currency: 'INR',
  locale: 'en-IN',
  timezone: 'Asia/Kolkata',
  deliveryFee: 3900,
  freeDeliveryAbove: 49900,
  platformFee: 500,
  taxPercent: 5,
  feeTaxPercent: 18,
  acceptingOrders: true,
  defaultCommissionPercent: 20,
  riderPayoutPerDelivery: 3500,
  maxDeliveryKm: 10,
  serviceablePincodes: [],
  termsText: '',
  privacyText: '',
  refundText: '',
  riderWebAccess: false,
  riderAppAndroidUrl: TEST_APK.rider,
  riderAppIosUrl: '',
};

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const zPolicy = z.string().trim().max(20_000, 'Keep each policy page under 20,000 characters');

export const settingsSchema = z.object({
  appName: zText('App name', 30),
  tagline: zText('Tagline', 80),
  supportPhone: z.union([z.literal(''), zPhone]),
  supportEmail: z.union([z.literal(''), zEmail]),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code such as INR'),
  locale: z.string().regex(/^[a-z]{2}-[A-Z]{2}$/, 'Use a locale such as en-IN'),
  timezone: z.string().refine(isTimeZone, 'Unknown time zone'),
  deliveryFee: zAmount,
  freeDeliveryAbove: zAmount,
  platformFee: zAmount,
  taxPercent: z.number().min(0).max(40),
  feeTaxPercent: z.number().min(0).max(40),
  acceptingOrders: z.boolean(),
  defaultCommissionPercent: z.number().min(0).max(90),
  riderPayoutPerDelivery: zAmount,
  maxDeliveryKm: z.number().min(0).max(100),
  serviceablePincodes: z.array(zPincode).max(500),
  termsText: zPolicy,
  riderWebAccess: z.boolean(),
  riderAppAndroidUrl: z.union([z.literal(''), z.string().trim().url('Enter a full link starting with https://').max(500)]),
  riderAppIosUrl: z.union([z.literal(''), z.string().trim().url('Enter a full link starting with https://').max(500)]),
  privacyText: zPolicy,
  refundText: zPolicy,
});

export async function getSettings(db: Queryable): Promise<Settings> {
  const [row] = await db.query<{ data: Partial<Settings> }>('SELECT data FROM settings WHERE id = 1');
  return { ...DEFAULT_SETTINGS, ...(row?.data ?? {}) };
}

export async function saveSettings(db: Queryable, settings: Settings): Promise<Settings> {
  await db.query(
    `INSERT INTO settings (id, data) VALUES (1, $1::jsonb)
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [JSON.stringify(settings)],
  );
  return settings;
}

/** Only the fields customers may see (no commission or rider pay). */
export function toPublicSettings(s: Settings): PublicSettings {
  return {
    appName: s.appName,
    tagline: s.tagline,
    supportPhone: s.supportPhone,
    supportEmail: s.supportEmail,
    currency: s.currency,
    locale: s.locale,
    deliveryFee: s.deliveryFee,
    freeDeliveryAbove: s.freeDeliveryAbove,
    platformFee: s.platformFee,
    taxPercent: s.taxPercent,
    acceptingOrders: s.acceptingOrders,
    riderWebAccess: s.riderWebAccess,
    riderAppAndroidUrl: s.riderAppAndroidUrl,
    riderAppIosUrl: s.riderAppIosUrl,
  };
}
