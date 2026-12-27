import { z } from 'zod';
import { BHIWANDI_ZONE, inServiceArea } from '../../shared/geo.ts';
import type { PublicSettings, Settings } from '../../shared/types.ts';
import { TEST_APK } from '../../shared/constants.ts';
import type { Queryable } from '../db/types.ts';
import { zAmount, zEmail, zPhone, zText, zPincode } from '../lib/validate.ts';

// Defaults for a new installation. Owners change these from Owner > Settings.
export const DEFAULT_SETTINGS: Settings = {
  appName: 'Wahh! Zaika',
  tagline: 'Har bite pe wahh!',
  supportPhone: '',
  supportEmail: '',
  currency: 'INR',
  locale: 'en-IN',
  timezone: 'Asia/Kolkata',
  deliveryFee: 3900,
  freeDeliveryAbove: 49900,
  platformFee: 500,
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
  // Bhiwandi city centre. The corners are the zone; the 6 km is for older phone apps, which know only a circle.
  serviceAreaName: 'Bhiwandi',
  serviceAreaLat: 19.2967,
  serviceAreaLng: 73.0631,
  serviceAreaKm: 6,
  serviceAreaCorners: BHIWANDI_ZONE,
  orderApproval: true,
  // Off until an owner sets the office and switches it on.
  officeLock: false,
  officeLat: null,
  officeLng: null,
  officeRadiusMetres: 150,
  riderSelfAssign: false,
  referrerPoints: 50,
  friendPoints: 25,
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
  serviceAreaName: zText('Area name', 40),
  serviceAreaLat: z.number().min(-90).max(90),
  serviceAreaLng: z.number().min(-180).max(180),
  serviceAreaKm: z.number().min(0, 'Use 0 to deliver anywhere').max(100),
  serviceAreaCorners: z
    .array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]))
    .min(3, 'The zone needs at least 3 corners')
    .max(60)
    .default(BHIWANDI_ZONE),
  orderApproval: z.boolean().default(true),
  riderSelfAssign: z.boolean(),
  referrerPoints: z.number().int().min(0).max(1000).default(DEFAULT_SETTINGS.referrerPoints),
  friendPoints: z.number().int().min(0).max(1000).default(DEFAULT_SETTINGS.friendPoints),
});

/** The office lock has its own page and rules, so the Settings form never changes it. */
export type OfficeSettings = Pick<Settings, 'officeLock' | 'officeLat' | 'officeLng' | 'officeRadiusMetres'>;
export const officeOf = ({ officeLock, officeLat, officeLng, officeRadiusMetres }: Settings): OfficeSettings => ({
  officeLock,
  officeLat,
  officeLng,
  officeRadiusMetres,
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

/**
 * Why a point cannot be served, or null when it is inside the delivery area.
 * `what` names the point in the message ("This address", "Your restaurant").
 */
export function outsideServiceArea(settings: Settings, point: { lat: number | null; lng: number | null }, what: string): string | null {
  if (settings.serviceAreaKm <= 0) return null;
  const inside = inServiceArea(settings, point);
  if (inside === null) return `${what} needs a location pin, so we can check it is in ${settings.serviceAreaName}.`;
  return inside ? null : `We deliver only in ${settings.serviceAreaName} right now. ${what} is outside our delivery zone.`;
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
    acceptingOrders: s.acceptingOrders,
    riderWebAccess: s.riderWebAccess,
    riderAppAndroidUrl: s.riderAppAndroidUrl,
    riderAppIosUrl: s.riderAppIosUrl,
    serviceAreaName: s.serviceAreaName,
    serviceAreaLat: s.serviceAreaLat,
    serviceAreaLng: s.serviceAreaLng,
    serviceAreaKm: s.serviceAreaKm,
    serviceAreaCorners: s.serviceAreaCorners,
    riderSelfAssign: s.riderSelfAssign,
    referrerPoints: s.referrerPoints,
    friendPoints: s.friendPoints,
  };
}
