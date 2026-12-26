// One rider in a line: status, orders now and today, phone number and location.
import { MapPin, Phone } from 'lucide-react';
import { LIMITS } from '../../../shared/constants.ts';
import type { LiveRider } from '../../../shared/types.ts';
import { Badge } from '../../components/ui/Feedback.tsx';
import { formatDistance, freshness, plural } from '../../lib/format.ts';
import { Link } from 'react-router';
import { inServiceArea } from '../../../shared/geo.ts';
import { PersonPhoto } from '../../components/ui/PersonPhoto.tsx';
import { useConfig } from '../../state/config.tsx';

export const RIDER_STATUS = { online: 'Online', break: 'On a break', offline: 'Offline' } as const;

export const riderHere = (rider: LiveRider) => (rider.lat !== null && rider.lng !== null ? { lat: rider.lat, lng: rider.lng } : null);
export const isOldLocation = (rider: LiveRider, now: number) =>
  !rider.locationUpdatedAt || now - Date.parse(rider.locationUpdatedAt) > LIMITS.riderLocationMaxAgeSeconds * 1000;

/** The order they are busy with: food already on the bike comes first. */
const currentTask = (rider: LiveRider) => rider.orders.find((o) => o.status === 'picked_up') ?? rider.orders[0];

/** What the rider is doing now, in a few words. */
export function riderDoing(rider: LiveRider): string {
  const task = currentTask(rider);
  if (task) {
    if (task.status === 'picked_up') return task.reachedCustomer ? `At the door of ${task.customerName}` : `Taking food to ${task.customerName}`;
    return task.reachedRestaurant ? `Waiting for food at ${task.restaurantName}` : `Going to ${task.restaurantName}`;
  }
  return rider.status === 'online' ? 'Free, waiting for an order' : rider.status === 'break' ? 'On a break' : 'Not working now';
}

/** Where the rider is heading. */
export function riderTarget(rider: LiveRider): { lat: number; lng: number; name: string } | null {
  const task = currentTask(rider);
  if (!task) return null;
  const [lat, lng, name] =
    task.status === 'picked_up'
      ? [task.customerLat, task.customerLng, task.customerName]
      : [task.restaurantLat, task.restaurantLng, task.restaurantName];
  return lat !== null && lng !== null ? { lat, lng, name } : null;
}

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
  const here = riderHere(rider);
  const inZone = settings.serviceAreaKm > 0 ? inServiceArea(settings, rider) : null;
  const old = isOldLocation(rider, now);
  return (
    <div className="rider-facts">
      <span className="rider-facts-name">
        <Link to={`/admin/riders/${rider.id}`} className="rider-name-link">
          <PersonPhoto src={rider.photoUrl} name={rider.name} size={30} />
          <strong>{rider.name}</strong>
        </Link>
        <span className="small nowrap">
          <span className={`dot status-${rider.status}`} aria-hidden="true" /> {RIDER_STATUS[rider.status]}
        </span>
        {current && <Badge>Current rider</Badge>}
      </span>
      <span className="small rider-facts-orders">
        <strong>{rider.orders.length ? plural(rider.orders.length, 'order') : 'No orders'}</strong> now, {rider.deliveredToday} delivered today
        {rider.orders.length > 0 && <span className="block">{riderDoing(rider)}</span>}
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
