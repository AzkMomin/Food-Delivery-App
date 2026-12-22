import { t } from './i18n.ts';
/** Asks the browser for the current position, with a friendly error. */
export function currentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error(t('This device cannot share its location.')));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: round(position.coords.latitude), lng: round(position.coords.longitude) }),
      (error) =>
        reject(
          new Error(
            error.code === error.PERMISSION_DENIED
              ? t('Location permission is off. Allow it in your browser settings and try again.')
              : t('Could not find your location. Please try again.'),
          ),
        ),
      // A fresh fix every time: the person tapped the button because they want where they are now.
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}

export const round = (value: number) => Math.round(value * 1e6) / 1e6;

/** Opens turn-by-turn directions in the phone's map app. */
export function directionsUrl(to: { lat: number | null; lng: number | null; address: string }): string {
  const destination = to.lat !== null && to.lng !== null ? `${to.lat},${to.lng}` : to.address;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

/** Straight-line distance between two points, in kilometres. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Whether a point is inside the delivery area (Owner > Settings > Delivery area). */
export function areaCheck(
  settings: {
    serviceAreaLat: number;
    serviceAreaLng: number;
    serviceAreaKm: number;
  },
  point: { lat: number | null; lng: number | null },
): { inside: boolean; km: number } | null {
  if (point.lat == null || point.lng == null) return null;
  const km =
    Math.round(
      distanceKm(point as { lat: number; lng: number }, {
        lat: settings.serviceAreaLat,
        lng: settings.serviceAreaLng,
      }) * 10,
    ) / 10;
  return {
    inside: settings.serviceAreaKm <= 0 || km <= settings.serviceAreaKm,
    km,
  };
}

/** Google Maps directions from the phone's position (or a given start) to a place. */
export function routeUrl(to: { lat: number | null; lng: number | null; address: string }, from?: { lat: number; lng: number } | null): string {
  const destination = to.lat !== null && to.lng !== null ? `${to.lat},${to.lng}` : to.address;
  const origin = from ? `&origin=${from.lat},${from.lng}` : '';
  return `https://www.google.com/maps/dir/?api=1${origin}&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler`;
}
