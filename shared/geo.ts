// The delivery zone: used by the server (to refuse addresses) and the website (to explain it).

export interface Point {
  lat: number;
  lng: number;
}
type MaybePoint = { lat: number | null; lng: number | null };

/** A corner of the zone: [latitude, longitude]. */
export type Corner = [lat: number, lng: number];

export interface ServiceArea {
  serviceAreaLat: number;
  serviceAreaLng: number;
  /** 0 = deliver anywhere. Otherwise the corners below are the zone (or, without corners, a circle of this size). */
  serviceAreaKm: number;
  serviceAreaCorners: Corner[];
}

/**
 * Bhiwandi: north to Katai village, east to Mahindra Happinest and Tata Amantra on the Kalyan
 * bypass, south to Anjurphata, west to Karivali village. Owners move the corners in Settings.
 */
export const BHIWANDI_ZONE: Corner[] = [
  [19.327, 73.04],
  [19.327, 73.07],
  [19.312, 73.096],
  [19.29, 73.099],
  [19.262, 73.099],
  [19.262, 73.044],
  [19.28, 73.033],
  [19.31, 73.033],
];

/** Straight-line distance in kilometres. */
export function kmBetween(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The compass direction from one point to the other, in degrees (0 = north, 90 = east). */
export function bearing(from: Point, to: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const y = Math.sin(rad(to.lng - from.lng)) * Math.cos(rad(to.lat));
  const x = Math.cos(rad(from.lat)) * Math.sin(rad(to.lat)) - Math.sin(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.cos(rad(to.lng - from.lng));
  return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360;
}

function insideCorners(corners: Corner[], { lat, lng }: Point): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [lat1, lng1] = corners[i]!;
    const [lat2, lng2] = corners[j]!;
    if (lat1 > lat !== lat2 > lat && lng < ((lng2 - lng1) * (lat - lat1)) / (lat2 - lat1) + lng1) inside = !inside;
  }
  return inside;
}

/** True or false, or null when there is no point to check. */
export function inServiceArea(area: ServiceArea, point: MaybePoint): boolean | null {
  if (point.lat == null || point.lng == null) return null;
  if (area.serviceAreaKm <= 0) return true;
  const here = { lat: point.lat, lng: point.lng };
  if (area.serviceAreaCorners.length >= 3) return insideCorners(area.serviceAreaCorners, here);
  return kmBetween(here, { lat: area.serviceAreaLat, lng: area.serviceAreaLng }) <= area.serviceAreaKm;
}
