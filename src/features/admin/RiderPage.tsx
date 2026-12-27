// One rider, live: where they are and which way they are going, what they are doing, and their day.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft, FileText, MapPin, Navigation, Phone } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { LiveRider, RiderDetail } from '../../../shared/types.ts';
import { api, ApiError } from '../../api/client.ts';
import type { MapLine, MapPoint } from '../../components/map/LiveMap.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable, Skeleton } from '../../components/ui/Feedback.tsx';
import { StatTile } from '../../components/ui/Misc.tsx';
import { PersonPhoto } from '../../components/ui/PersonPhoto.tsx';
import { formatDistance, freshness } from '../../lib/format.ts';
import { distanceKm, routeUrl } from '../../lib/geo.ts';
import { useNow, usePageTitle } from '../../lib/hooks.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { DayPicker, RiderDayView } from '../shared/RiderDayView.tsx';
import { RiderFileDialog } from './RiderFileDialog.tsx';
import { isOldLocation, RIDER_STATUS, riderDoing, riderHere, riderTarget } from './RiderFacts.tsx';

const LiveMap = lazy(() => import('../../components/map/LiveMap.tsx'));

export default function RiderPage() {
  const { id = '' } = useParams();
  const { settings } = useConfig();
  const [day, setDay] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['admin-rider', id, day],
    queryFn: () => api.get<RiderDetail>(`/admin/riders/${Number(id) || 0}${day ? `?day=${day}` : ''}`),
    refetchInterval: 8000,
    placeholderData: keepPreviousData,
  });
  usePageTitle(query.data?.rider.name ?? 'Rider', settings.appName);
  if (query.error instanceof ApiError && query.error.status === 404)
    return (
      <EmptyState title="Rider not found" text="They may be waiting for approval or disabled." action={<Link to="/admin/riders">All riders</Link>} />
    );
  return (
    <div className="stack">
      <Link to="/admin/riders" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" /> All riders
      </Link>
      <Loadable query={query}>
        {(data) => (
          <>
            <RiderNow data={data} />
            <section className="panel stack" aria-labelledby="day-title">
              <div className="section-head">
                <h2 id="day-title">Login, logout and orders</h2>
                <DayPicker day={data.day.day} onChange={setDay} />
              </div>
              <DayOf data={data} />
            </section>
          </>
        )}
      </Loadable>
    </div>
  );
}

function DayOf({ data }: { data: RiderDetail }) {
  const money = useMoney();
  return (
    <RiderDayView
      day={data.day}
      orderLink={(id, text) => <Link to={`/admin/orders/${id}`}>{text}</Link>}
      extra={
        <StatTile
          label="Cash in hand now"
          value={money(data.day.cashInHand)}
          hint={<Link to={`/admin/handovers?rider=${data.rider.id}`}>Handovers</Link>}
        />
      }
    />
  );
}

function RiderNow({ data: { rider, trail } }: { data: RiderDetail }) {
  const now = useNow(10_000);
  const here = riderHere(rider);
  const target = riderTarget(rider);
  const old = isOldLocation(rider, now);
  const map = useMemo(() => mapOf(rider, old), [rider, old]);
  const [filing, setFiling] = useState(false);
  const left = here && target ? distanceKm(here, target) : null;
  return (
    <section className="panel stack" aria-label="Now">
      <div className="rider-head">
        <PersonPhoto src={rider.photoUrl} name={rider.name} size={64} />
        <div>
          <h1>{rider.name}</h1>
          <p>
            <span className={`dot status-${rider.status}`} aria-hidden="true" /> {RIDER_STATUS[rider.status]}
            {rider.vehicleNumber && <span className="muted">, {rider.vehicleNumber}</span>}
          </p>
        </div>
        <Button size="sm" variant="secondary" icon={<FileText size={16} />} onClick={() => setFiling(true)}>
          Documents and details
        </Button>
        {filing && <RiderFileDialog id={rider.id} name={rider.name} onClose={() => setFiling(false)} />}
        {rider.phone && (
          <a className={buttonClass({ variant: 'secondary', size: 'sm' })} href={`tel:${rider.phone}`}>
            <Phone size={16} aria-hidden="true" /> {rider.phone}
          </a>
        )}
      </div>
      <p className="rider-doing">
        <strong>{riderDoing(rider)}</strong>
        {left !== null && `, ${formatDistance(Math.round(left * 10) / 10)} left`}
        {!old && rider.speedKmh !== null && rider.speedKmh >= 3 && `, ${Math.round(rider.speedKmh)} km/h`}
      </p>
      {here ? (
        <>
          <Suspense fallback={<Skeleton className="live-map tall" />}>
            <LiveMap className="tall" points={map.points} lines={map.lines} trail={trail} label={`Where ${rider.name} is`} />
          </Suspense>
          <div className="map-actions">
            <a
              className={buttonClass({ size: 'sm' })}
              href={`https://www.google.com/maps/search/?api=1&query=${here.lat},${here.lng}`}
              target="_blank"
              rel="noreferrer"
            >
              <MapPin size={16} aria-hidden="true" /> Exact place in Google Maps
            </a>
            {target && (
              <a
                className={buttonClass({ variant: 'secondary', size: 'sm' })}
                href={routeUrl({ ...target, address: '' }, here)}
                target="_blank"
                rel="noreferrer"
              >
                <Navigation size={16} aria-hidden="true" /> Road directions to {target.name}
              </a>
            )}
          </div>
          <p className={`small ${old ? 'old-location' : 'muted'}`}>
            {old
              ? `Last place, ${freshness(rider.locationUpdatedAt!, now)}. ${rider.status === 'offline' ? 'Riders share their location only while online.' : 'The phone has stopped sending its location.'}`
              : `Live, updated ${freshness(rider.locationUpdatedAt!, now)}. The arrow on the pin shows which way the rider is going; the blue line is the road already covered with orders.`}
          </p>
        </>
      ) : (
        <p className="muted">No location yet. It shows here as soon as the rider goes online.</p>
      )}
    </section>
  );
}

function mapOf(rider: LiveRider, old: boolean): { points: MapPoint[]; lines: MapLine[] } {
  const points: MapPoint[] = [];
  const lines: MapLine[] = [];
  for (const task of rider.orders) {
    if (task.restaurantLat !== null && task.restaurantLng !== null && task.status !== 'picked_up')
      points.push({ lat: task.restaurantLat, lng: task.restaurantLng, kind: 'restaurant', label: task.restaurantName, tag: task.restaurantName });
    if (task.customerLat !== null && task.customerLng !== null)
      points.push({ lat: task.customerLat, lng: task.customerLng, kind: 'home', label: task.customerName, tag: task.customerName });
  }
  const here = riderHere(rider);
  const target = riderTarget(rider);
  if (here) {
    points.push({ ...here, kind: 'rider', label: rider.name, tag: rider.name.split(' ')[0], faded: old, heading: old ? null : rider.heading });
    if (target) lines.push({ from: here, to: target });
  }
  return { points, lines };
}
