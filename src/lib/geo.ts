import { inServiceArea, kmBetween, type ServiceArea } from '../../shared/geo.ts';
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

export const distanceKm = kmBetween;

/** Whether a point is inside the delivery zone (Owner > Settings), and how far it is from the centre. */
export function areaCheck(settings: ServiceArea, point: { lat: number | null; lng: number | null }): { inside: boolean; km: number } | null {
  const inside = inServiceArea(settings, point);
  if (inside === null) return null;
  const km = kmBetween(point as { lat: number; lng: number }, { lat: settings.serviceAreaLat, lng: settings.serviceAreaLng });
  return { inside, km: Math.round(km * 10) / 10 };
}

/** Google Maps directions from the phone's position (or a given start) to a place. */
export function routeUrl(to: { lat: number | null; lng: number | null; address: string }, from?: { lat: number; lng: number } | null): string {
  const destination = to.lat !== null && to.lng !== null ? `${to.lat},${to.lng}` : to.address;
  const origin = from ? `&origin=${from.lat},${from.lng}` : '';
  return `https://www.google.com/maps/dir/?api=1${origin}&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler`;
}
