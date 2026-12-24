// One rider in a line: status, orders now and today, phone number and location.
import { MapPin, Phone } from 'lucide-react';
import { LIMITS } from '../../../shared/constants.ts';
import type { LiveRider } from '../../../shared/types.ts';
import { Badge } from '../../components/ui/Feedback.tsx';
import { formatDistance, freshness, plural } from '../../lib/format.ts';
import { distanceKm } from '../../lib/geo.ts';
import { useConfig } from '../../state/config.tsx';

export const RIDER_STATUS = { online: 'Online', break: 'On a break', offline: 'Offline' } as const;

export function RiderFacts({
  rider,
  fromRestaurant = null,
  current = false,
  now = Date.now(),
}: {
  rider: LiveRider;
  /** Distance to the restaurant, when choosing a rider for an order. */
  fromRestaurant?: number | null;
  current?: boolean;
  now?: number;
}) {
  const { settings } = useConfig();
  const here = rider.lat !== null && rider.lng !== null ? { lat: rider.lat, lng: rider.lng } : null;
  const fromCentre = here ? distanceKm(here, { lat: settings.serviceAreaLat, lng: settings.serviceAreaLng }) : null;
  const inZone = fromCentre === null || settings.serviceAreaKm <= 0 ? null : fromCentre <= settings.serviceAreaKm;
  const old = !rider.locationUpdatedAt || now - Date.parse(rider.locationUpdatedAt) > LIMITS.riderLocationMaxAgeSeconds * 1000;
  return (
    <div className="rider-facts">
      <span className="rider-facts-name">
        <strong>{rider.name}</strong>
        <span className="small nowrap">
          <span className={`dot status-${rider.status}`} aria-hidden="true" /> {RIDER_STATUS[rider.status]}
        </span>
        {current && <Badge>Current rider</Badge>}
      </span>
      <span className="small rider-facts-orders">
        <strong>{rider.orders.length ? plural(rider.orders.length, 'order') : 'No orders'}</strong> now, {rider.deliveredToday} delivered today
        {rider.orders.length > 0 && <span className="muted block">{rider.orders.map((o) => `#${o.orderNo}`).join(', ')}</span>}
      </span>
      <span className="rider-facts-contact">
        {rider.phone && (
          <a className="call-link small" href={`tel:${rider.phone}`} aria-label={`Call ${rider.name}`}>
            <Phone size={14} aria-hidden="true" /> {rider.phone}
          </a>
        )}
        {here ? (
          <a
            className="call-link location-link small"
            href={`https://www.google.com/maps?q=${here.lat},${here.lng}`}
            target="_blank"
            rel="noreferrer"
            aria-label={`Location of ${rider.name} on the map`}
          >
            <MapPin size={14} aria-hidden="true" />
            <span>
              {fromRestaurant !== null
                ? `${formatDistance(fromRestaurant)} from the restaurant`
                : inZone === null
                  ? 'See on the map'
                  : `${inZone ? 'Inside' : 'Outside'} ${settings.serviceAreaName} zone`}
              {rider.locationUpdatedAt && <span className={old ? 'old-location' : 'muted'}>, {freshness(rider.locationUpdatedAt, now)}</span>}
            </span>
          </a>
        ) : (
          <span className="muted small">No location yet</span>
        )}
      </span>
    </div>
  );
}
