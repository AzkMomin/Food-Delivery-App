// The owner shapes the delivery zone: drag a corner to move it, tap a small dot to add one,
// double-tap a corner to remove it.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { Corner } from '../../../shared/geo.ts';
import { tileLayer } from './LiveMap.tsx';

const round = (value: number) => Math.round(value * 1e5) / 1e5;
const dot = (className: string, size: number) => L.divIcon({ className, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

export default function ZoneEditor({ corners, onChange }: { corners: Corner[]; onChange: (corners: Corner[]) => void }) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  useEffect(() => {
    const instance = L.map(element.current!, { scrollWheelZoom: false, doubleClickZoom: false });
    tileLayer().addTo(instance);
    instance.fitBounds(L.latLngBounds(corners), { padding: [24, 24] });
    layer.current = L.layerGroup().addTo(instance);
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
    };
    // Created once; the shape follows `corners` below.
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    const group = layer.current;
    if (!group || !map.current) return;
    group.clearLayers();
    const shape = L.polygon(corners, { className: 'map-area', weight: 3, fillOpacity: 0.1, interactive: false }).addTo(group);
    corners.forEach((corner, index) => {
      const marker = L.marker(corner, {
        draggable: true,
        autoPan: true,
        icon: dot('zone-corner', 22),
        title: `Corner ${index + 1}`,
        alt: `Corner ${index + 1}`,
      }).addTo(group);
      marker.on('drag', () => {
        const { lat, lng } = marker.getLatLng();
        shape.setLatLngs(corners.map((c, i) => (i === index ? [lat, lng] : c)));
      });
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLatLng();
        changed.current(corners.map((c, i): Corner => (i === index ? [round(lat), round(lng)] : c)));
      });
      marker.on('dblclick', () => corners.length > 3 && changed.current(corners.filter((_, i) => i !== index)));
      const next = corners[(index + 1) % corners.length]!;
      const middle: Corner = [round((corner[0] + next[0]) / 2), round((corner[1] + next[1]) / 2)];
      L.marker(middle, { icon: dot('zone-add', 14), title: 'Add a corner here', alt: 'Add a corner here' })
        .on('click', () => corners.length < 60 && changed.current([...corners.slice(0, index + 1), middle, ...corners.slice(index + 1)]))
        .addTo(group);
    });
  }, [corners]);

  return <div ref={element} className="live-map tall" role="region" aria-label="Delivery zone" />;
}
