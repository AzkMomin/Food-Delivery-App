// The office lock for admins (Owner > Admin access). While it is on, an admin logs in without a
// key only on a device an owner approved, at the office or at a place approved for that device.
// Anything else needs a 20-character key: made for that login, shown only to owners, for that
// device only, and gone once used.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { kmBetween, type Point } from '../../shared/geo.ts';
import type { AdminDevice, AdminLoginRequest, Settings } from '../../shared/types.ts';
import type { Db, Queryable } from '../db/types.ts';
import type { AppEnv } from '../env.ts';
import { HttpError, notFound } from '../lib/errors.ts';
import { ringStaff } from './orderNotices.ts';
import { getSettings } from './settings.ts';
import { iso } from './util.ts';

export const KEY_LENGTH = 20;
const KEY_MINUTES = 30;
const KEY_TRIES = 5;
/** No 0/O, 1/I/L: easy to read out on the phone. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const makeKey = () => Array.from({ length: KEY_LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const hash = (deviceId: string) => createHash('sha256').update(deviceId).digest('hex');
const clean = (key: string) => key.toUpperCase().replace(/[^A-Z0-9]/g, '');

export interface LoginPlace {
  /** A random id the browser or app keeps. */
  deviceId?: string;
  lat?: number;
  lng?: number;
  key?: string;
}

const isNear = (settings: Settings, a: Point, b: Point) => kmBetween(a, b) * 1000 <= settings.officeRadiusMetres;

/** Throws unless this admin may log in here, on this device. Call it only after the password was right. */
export async function assertAdminMayLogin(
  db: Db,
  env: AppEnv,
  admin: { id: number; name: string },
  place: LoginPlace,
  deviceName: string,
): Promise<void> {
  const settings = await getSettings(db);
  if (!settings.officeLock || settings.officeLat === null || settings.officeLng === null) return;
  if (!place.deviceId || place.lat === undefined || place.lng === undefined) {
    throw new HttpError(403, 'location_needed', 'Turn on location to log in as an admin.');
  }
  const here = { lat: place.lat, lng: place.lng };
  const device = hash(place.deviceId);
  const office = { lat: settings.officeLat, lng: settings.officeLng };

  const known = await db.query<{ id: number; lat: number; lng: number }>(
    'SELECT id, lat, lng FROM admin_devices WHERE user_id = $1 AND device_hash = $2',
    [admin.id, device],
  );
  const approved = known.find((row) => isNear(settings, row, here)) ?? (isNear(settings, office, here) ? known[0] : undefined);
  if (approved) {
    await db.query('UPDATE admin_devices SET last_used_at = now() WHERE id = $1', [approved.id]);
    return;
  }
  if (place.key) return useKey(db, settings, admin.id, device, deviceName, here, place.key);

  // One waiting key per device: asking again at the same place keeps it, so the owner reads out one key.
  const [waiting] = await db.query<{ lat: number; lng: number }>(
    'SELECT lat, lng FROM admin_login_requests WHERE user_id = $1 AND device_hash = $2 AND expires_at > now() AND attempts < $3',
    [admin.id, device, KEY_TRIES],
  );
  if (!waiting || !isNear(settings, waiting, here)) {
    await db.query(
      `INSERT INTO admin_login_requests (user_id, device_hash, device_name, lat, lng, login_key, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(mins => $7))
       ON CONFLICT (user_id, device_hash) DO UPDATE SET device_name = $3, lat = $4, lng = $5, login_key = $6, attempts = 0,
         created_at = now(), expires_at = EXCLUDED.expires_at`,
      [admin.id, device, deviceName, here.lat, here.lng, makeKey(), KEY_MINUTES],
    );
    await ringStaff(
      db,
      env,
      {
        title: `${admin.name} needs a login key`,
        body: `${deviceName}. Give the key only if you know it is them.`,
        url: '/owner/admin-access',
        tag: `admin-key-${admin.id}`,
      },
      ['owner'],
    );
  }
  throw new HttpError(403, 'key_needed', 'This is a new device or place. Ask the owner for the 20-character key.');
}

async function useKey(db: Db, settings: Settings, userId: number, device: string, deviceName: string, here: Point, typed: string): Promise<void> {
  // Counted before comparing, so tries sent at the same moment cannot get around the limit.
  const [request] = await db.query<{ id: number; login_key: string; attempts: number; lat: number; lng: number }>(
    `UPDATE admin_login_requests SET attempts = attempts + 1 WHERE user_id = $1 AND device_hash = $2 AND expires_at > now()
     RETURNING id, login_key, attempts, lat, lng`,
    [userId, device],
  );
  if (!request || request.attempts > KEY_TRIES || !isNear(settings, request, here)) {
    if (request) await db.query('DELETE FROM admin_login_requests WHERE id = $1', [request.id]);
    throw new HttpError(403, 'key_expired', 'This key no longer works. Log in again to get a new one.');
  }
  const key = clean(typed);
  if (key.length !== KEY_LENGTH || !timingSafeEqual(Buffer.from(key), Buffer.from(request.login_key))) {
    throw new HttpError(403, 'key_wrong', 'This key is not correct. Check it with the owner.');
  }
  await db.transaction(async (tx) => {
    const [used] = await tx.query('DELETE FROM admin_login_requests WHERE id = $1 RETURNING id', [request.id]);
    if (!used) throw new HttpError(403, 'key_expired', 'This key no longer works. Log in again to get a new one.');
    await tx.query('INSERT INTO admin_devices (user_id, device_hash, device_name, lat, lng) VALUES ($1, $2, $3, $4, $5)', [
      userId,
      device,
      deviceName,
      here.lat,
      here.lng,
    ]);
  });
}

/** For owners: logins waiting for their key, and approved devices. */
export async function adminAccess(db: Queryable): Promise<{ requests: AdminLoginRequest[]; devices: AdminDevice[] }> {
  const { officeLat, officeLng } = await getSettings(db);
  const metres = (row: Point) =>
    officeLat === null || officeLng === null ? null : Math.round(kmBetween(row, { lat: officeLat, lng: officeLng }) * 1000);
  const requests = await db.query<{ id: number; name: string; device_name: string; lat: number; lng: number; login_key: string; expires_at: Date }>(
    `SELECT r.*, u.name FROM admin_login_requests r JOIN users u ON u.id = r.user_id
     WHERE r.expires_at > now() AND r.attempts < $1 AND u.status = 'active' ORDER BY r.created_at DESC`,
    [KEY_TRIES],
  );
  const devices = await db.query<{ id: number; name: string; device_name: string; lat: number; lng: number; approved_at: Date; last_used_at: Date }>(
    'SELECT d.*, u.name FROM admin_devices d JOIN users u ON u.id = d.user_id ORDER BY d.last_used_at DESC LIMIT 200',
  );
  return {
    requests: requests.map((r) => ({
      id: r.id,
      name: r.name,
      device: r.device_name,
      lat: r.lat,
      lng: r.lng,
      metresFromOffice: metres(r),
      key: r.login_key.match(/.{5}/g)!.join('-'),
      expiresAt: iso(r.expires_at)!,
    })),
    devices: devices.map((d) => ({
      id: d.id,
      name: d.name,
      device: d.device_name,
      lat: d.lat,
      lng: d.lng,
      metresFromOffice: metres(d),
      approvedAt: iso(d.approved_at)!,
      lastUsedAt: iso(d.last_used_at)!,
    })),
  };
}

/** Forgets a device and logs that admin out everywhere: the next login needs a new key. */
export async function removeAdminDevice(db: Db, id: number): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx.query<{ user_id: number }>('DELETE FROM admin_devices WHERE id = $1 RETURNING user_id', [id]);
    if (!row) throw notFound('Device');
    await tx.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [row.user_id]);
  });
}
