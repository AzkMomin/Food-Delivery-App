// Map for order tracking. Loaded only when needed (see OrderPage).
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export interface MapPoint {
  lat: number;
  lng: number;
  kind: 'restaurant' | 'home' | 'rider';
  label: string;
}

const svg = (path: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

const ICONS: Record<MapPoint['kind'], string> = {
  restaurant: svg('<path d="M4 11h16v2a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7z"/><path d="M8 7V4M12 7V4M16 7V4"/>'),
  home: svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),
  rider: svg('<circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M8.5 17h7l-3-8h3M9 9h3.5"/>'),
};

export default function LiveMap({ points }: { points: MapPoint[] }) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    const instance = L.map(element.current!, { scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(instance);
    instance.setView([points[0]?.lat ?? 18.5204, points[0]?.lng ?? 73.8567], 13);
    markers.current = L.layerGroup().addTo(instance);
    map.current = instance;
    fitted.current = false;
    return () => {
      instance.remove();
      map.current = null;
    };
    // The map is created once; markers are updated below.
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !markers.current) return;
    markers.current.clearLayers();
    for (const point of points) {
      L.marker([point.lat, point.lng], {
        icon: L.divIcon({ className: `map-pin map-pin-${point.kind}`, html: ICONS[point.kind], iconSize: [34, 34], iconAnchor: [17, 17] }),
        title: point.label,
        alt: point.label,
      }).addTo(markers.current);
    }
    if (points.length > 1) {
      const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
      if (!fitted.current || !instance.getBounds().contains(bounds)) {
        instance.fitBounds(bounds.pad(0.3), { maxZoom: 15 });
        fitted.current = true;
      }
    }
  }, [points]);

  return <div ref={element} className="live-map" role="region" aria-label="Delivery map" />;
}
