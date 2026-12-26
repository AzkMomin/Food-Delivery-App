// A map to place a pin exactly on a door or a restaurant. Drag the pin, or tap the map.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { ServiceArea } from '../../../shared/geo.ts';
import { tileLayer, zoneShape, type LatLng } from './LiveMap.tsx';
import { t } from '../../lib/i18n.ts';

const PIN =
  '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 22s7-6.4 7-12.2A7 7 0 0 0 5 9.8C5 15.6 12 22 12 22z" fill="currentColor" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="9.6" r="2.6" fill="#fff"/></svg>';

export default function PinPicker({
  value,
  onChange,
  area,
  label = t('Location on the map'),
  zoom = 17,
}: {
  value: LatLng | null;
  onChange: (point: LatLng) => void;
  /** The delivery zone, drawn around the pin. */
  area: ServiceArea;
  label?: string;
  /** How close to zoom in on the pin. */
  zoom?: number;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  useEffect(() => {
    const start = value ?? { lat: area.serviceAreaLat, lng: area.serviceAreaLng };
    const instance = L.map(element.current!, {
      scrollWheelZoom: false,
      tap: true,
    } as L.MapOptions);
    tileLayer().addTo(instance);
    instance.setView([start.lat, start.lng], value ? zoom : 13);
    zoneShape(area)?.addTo(instance);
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
    };
    // Created once; the pin follows `value` below.
    // eslint-disable-next-line
  }, []);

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
