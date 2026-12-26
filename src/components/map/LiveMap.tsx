// Map for tracking orders and riders. Loaded only when needed (lazy imports).
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { ServiceArea } from '../../../shared/geo.ts';
import { t } from '../../lib/i18n.ts';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapPoint extends LatLng {
  /** `origin` is a small dot: where a rider was when the order was given to them. */
  kind: 'restaurant' | 'home' | 'rider' | 'me' | 'origin';
  label: string;
  /** Shown above the pin all the time (rider names on the admin map). */
  tag?: string;
  /** A stale rider location is drawn faded. */
  faded?: boolean;
  /** Which way they are moving (degrees, 0 = north): drawn as an arrow on the pin. */
  heading?: number | null;
  /** Called when the pin is tapped. */
  onClick?: () => void;
}

/** A dashed line from one point to the next: where someone is heading. */
export interface MapLine {
  from: LatLng;
  to: LatLng;
}

const svg = (path: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

const ICONS: Record<MapPoint['kind'], string> = {
  restaurant: svg('<path d="M4 11h16v2a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7z"/><path d="M8 7V4M12 7V4M16 7V4"/>'),
  home: svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),
  rider: svg('<circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M8.5 17h7l-3-8h3M9 9h3.5"/>'),
  me: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  origin: '',
};

const escape = (text: string) => text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export function tileLayer() {
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
}

/** The delivery zone as a shape on the map, or null when we deliver anywhere. */
export function zoneShape(area: ServiceArea): L.Polygon | L.Circle | null {
  if (area.serviceAreaKm <= 0) return null;
  const style = { className: 'map-area', weight: 2, fillOpacity: 0.06, interactive: false };
  return area.serviceAreaCorners.length >= 3
    ? L.polygon(area.serviceAreaCorners, style)
    : L.circle([area.serviceAreaLat, area.serviceAreaLng], { ...style, radius: area.serviceAreaKm * 1000 });
}

export default function LiveMap({
  points,
  lines = [],
  trail = [],
  label = t('Delivery map'),
  className = '',
  center,
  area,
}: {
  points: MapPoint[];
  lines?: MapLine[];
  trail?: LatLng[];
  label?: string;
  className?: string;
  /** Where to look when there is nothing to show yet. */
  center?: LatLng;
  /** The delivery zone, drawn with its name. */
  area?: ServiceArea & { serviceAreaName: string };
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    const instance = L.map(element.current!, { scrollWheelZoom: false });
    tileLayer().addTo(instance);
    const first = points[0] ?? center ?? { lat: 19.2967, lng: 73.0631 };
    instance.setView([first.lat, first.lng], 14);
    layer.current = L.layerGroup().addTo(instance);
    map.current = instance;
    fitted.current = false;
    return () => {
      instance.remove();
      map.current = null;
    };
    // The map is created once; what is on it is updated below.
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    const instance = map.current;
    const group = layer.current;
    if (!instance || !group) return;
    group.clearLayers();
    const zone = area ? zoneShape(area) : null;
    if (area && zone) {
      zone.addTo(group);
      const top = zone.getBounds();
      // The name sits on the top edge, away from the pins.
      L.tooltip({ permanent: true, direction: 'center', className: 'map-tag map-zone' })
        .setLatLng([top.getNorth(), top.getCenter().lng])
        .setContent(escape(`${area.serviceAreaName} zone`))
        .addTo(group);
    }
    if (trail.length > 1) {
      L.polyline(
        trail.map((p) => [p.lat, p.lng] as [number, number]),
        { className: 'map-trail', weight: 4, opacity: 0.85 },
      ).addTo(group);
    }
    for (const line of lines) {
      L.polyline(
        [
          [line.from.lat, line.from.lng],
          [line.to.lat, line.to.lng],
        ],
        { className: 'map-route', weight: 3, dashArray: '6 8', opacity: 0.9 },
      ).addTo(group);
    }
    for (const point of points) {
      const small = point.kind === 'origin';
      const marker = L.marker([point.lat, point.lng], {
        icon: L.divIcon({
          className: `map-pin map-pin-${point.kind}${point.faded ? ' faded' : ''}`,
          html: ICONS[point.kind],
          iconSize: small ? [14, 14] : [34, 34],
          iconAnchor: small ? [7, 7] : [17, 17],
        }),
        title: point.label,
        alt: point.label,
        keyboard: Boolean(point.onClick),
        // Riders on top, the small "assigned here" dot underneath everything.
        zIndexOffset: point.kind === 'rider' ? 1000 : small ? -1000 : 0,
      }).addTo(group);
      if (point.heading != null) {
        const arrow = document.createElement('span');
        arrow.className = 'map-heading';
        arrow.style.transform = `rotate(${point.heading}deg)`;
        marker.getElement()?.append(arrow);
      }
      if (point.tag)
        marker.bindTooltip(escape(point.tag), {
          permanent: true,
          // Rider names sit to the side, so they stay readable when a rider stands at a pin.
          direction: point.kind === 'rider' ? 'right' : 'top',
          offset: point.kind === 'rider' ? [16, 0] : [0, -16],
          className: 'map-tag',
        });
      if (point.onClick) marker.on('click', point.onClick);
    }
    const all: LatLng[] = [...points, ...trail];
    if (zone && !fitted.current) {
      // Start with the whole zone in view.
      const view = zone.getBounds();
      all.forEach((p) => view.extend([p.lat, p.lng]));
      instance.fitBounds(view, { padding: [20, 20] });
      fitted.current = true;
      return;
    }
    if (all.length > 1) {
      const bounds = L.latLngBounds(all.map((p) => [p.lat, p.lng]));
      if (!fitted.current || !instance.getBounds().contains(bounds)) {
        instance.fitBounds(bounds.pad(0.25), { maxZoom: 16 });
        fitted.current = true;
      }
    } else if (all.length === 1 && !fitted.current) {
      instance.setView([all[0]!.lat, all[0]!.lng], 15);
      fitted.current = true;
    }
    // eslint-disable-next-line
  }, [points, lines, trail, JSON.stringify(area ? [area.serviceAreaKm, area.serviceAreaCorners, area.serviceAreaName] : null)]);

  return <div ref={element} className={`live-map ${className}`} role="region" aria-label={label} />;
}
