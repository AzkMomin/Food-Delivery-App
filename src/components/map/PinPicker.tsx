// A map to place a pin exactly on a door or a restaurant. Drag the pin, or tap the map.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { tileLayer, type LatLng } from './LiveMap.tsx';
import { t } from '../../lib/i18n.ts';

const PIN = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 22s7-6.4 7-12.2A7 7 0 0 0 5 9.8C5 15.6 12 22 12 22z" fill="currentColor" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="9.6" r="2.6" fill="#fff"/></svg>';

export default function PinPicker({
  value,
  onChange,
  area,
  label = t('Location on the map'),
  zoom = 17,
  fitArea = false,
}: {
  value: LatLng | null;
  onChange: (point: LatLng) => void;
  /** The delivery area, drawn as a circle. */
  area: (LatLng & { km: number }) | null;
  label?: string;
  /** How close to zoom in on the pin. */
  zoom?: number;
  /** Zoom out to show the whole area circle (for choosing the area itself). */
  fitArea?: boolean;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const circle = useRef<L.Circle | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  useEffect(() => {
    const start = value ?? area ?? { lat: 19.2967, lng: 73.0631 };
    const instance = L.map(element.current!, {
      scrollWheelZoom: false,
      tap: true,
    } as L.MapOptions);
    tileLayer().addTo(instance);
    instance.setView([start.lat, start.lng], value ? zoom : 13);
    circle.current = L.circle([start.lat, start.lng], {
      radius: 1,
      className: 'map-area',
      weight: 2,
      fillOpacity: 0.06,
      interactive: false,
    });
    const pin = L.marker([start.lat, start.lng], {
      draggable: true,
      autoPan: true,
      icon: L.divIcon({
        className: 'map-drop-pin',
        html: PIN,
        iconSize: [30, 30],
        iconAnchor: [15, 29],
      }),
      title: t('Drag me to the right place'),
      alt: t('Your pin'),
    }).addTo(instance);
    pin.on('dragend', () => {
      const p = pin.getLatLng();
      changed.current({ lat: round(p.lat), lng: round(p.lng) });
    });
    instance.on('click', (event: L.LeafletMouseEvent) => {
      pin.setLatLng(event.latlng);
      changed.current({
        lat: round(event.latlng.lat),
        lng: round(event.latlng.lng),
      });
    });
    map.current = instance;
    marker.current = pin;
    return () => {
      instance.remove();
      map.current = null;
      circle.current = null;
    };
    // Created once; the pin follows `value` below.
    // eslint-disable-next-line
  }, []);

  // The area circle follows the settings (the owner can change it while looking).
  const areaKey = area ? `${area.lat},${area.lng},${area.km}` : '';
  const fittedKm = useRef<number | null>(null);
  useEffect(() => {
    const ring = circle.current;
    if (!ring || !map.current) return;
    if (area && area.km > 0) {
      ring.setLatLng([area.lat, area.lng]);
      ring.setRadius(area.km * 1000);
      if (!map.current.hasLayer(ring)) ring.addTo(map.current);
      if (fitArea && fittedKm.current !== area.km) {
        map.current.fitBounds(ring.getBounds(), { padding: [12, 12] });
        fittedKm.current = area.km;
      }
    } else if (map.current.hasLayer(ring)) {
      ring.remove();
    }
    // eslint-disable-next-line
  }, [areaKey]);

  useEffect(() => {
    if (!value || !marker.current || !map.current) return;
    const current = marker.current.getLatLng();
    if (Math.abs(current.lat - value.lat) > 1e-6 || Math.abs(current.lng - value.lng) > 1e-6) {
      marker.current.setLatLng([value.lat, value.lng]);
      map.current.setView([value.lat, value.lng], Math.max(map.current.getZoom(), zoom));
    }
  }, [value]);

  return <div ref={element} className="live-map pin-picker" role="region" aria-label={label} />;
}

const round = (value: number) => Math.round(value * 1e6) / 1e6;
