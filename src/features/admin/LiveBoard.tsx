// The admin dashboard's live view: every order in progress, who is carrying it,
// their phone and location, on a map that updates by itself.
import { useQuery } from '@tanstack/react-query';
import { Phone, TriangleAlert } from 'lucide-react';
import { lazy, Suspense, useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { LIMITS } from '../../../shared/constants.ts';
import type { LiveBoard as Board, LiveOrder, LiveRider } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import type { MapLine, MapPoint } from '../../components/map/LiveMap.tsx';
import { EmptyState, Loadable, OrderStatusBadge, Skeleton } from '../../components/ui/Feedback.tsx';
import { formatTime, freshness, plural } from '../../lib/format.ts';
import { useNow } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { orderTone } from '../../lib/orderTone.ts';

const LiveMap = lazy(() => import('../../components/map/LiveMap.tsx'));

const isStale = (rider: LiveRider, now: number) =>
  !rider.locationUpdatedAt || now - Date.parse(rider.locationUpdatedAt) > LIMITS.riderLocationMaxAgeSeconds * 1000;

/** The latest step of an order and when it happened: the "current status" line. */
function latestStep(order: LiveOrder): { label: string; at: string } {
  const m = order.milestones;
  const steps: [string | null, string][] = [
    [m.reachedCustomerAt, 'Rider at the customer'],
    [m.pickedUpAt, 'Picked up, on the way'],
    [m.reachedRestaurantAt, 'Rider at the restaurant'],
    [m.readyAt, 'Food ready'],
    [m.riderAssignedAt, 'Rider assigned'],
    [m.acceptedAt, 'Accepted by the restaurant'],
    [m.placedAt, 'Order placed'],
  ];
  const found = steps.filter(([at]) => at).sort((a, b) => Date.parse(b[0]!) - Date.parse(a[0]!))[0]!;
  return { label: found[1], at: found[0]! };
}

export function LiveBoard() {
  const { settings } = useConfig();
  const now = useNow(10_000);
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['admin-live'],
    queryFn: () => api.get<{ board: Board }>('/admin/live'),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
  });

  const map = useMemo(() => {
    const board = query.data?.board;
    const points: MapPoint[] = [];
    const lines: MapLine[] = [];
    if (!board) return { points, lines };
    for (const order of board.orders) {
      const { restaurant, customer, rider } = order;
      const shop = restaurant.lat !== null && restaurant.lng !== null ? { lat: restaurant.lat, lng: restaurant.lng } : null;
      const home = customer.lat !== null && customer.lng !== null ? { lat: customer.lat, lng: customer.lng } : null;
      const open = () => navigate(`/admin/orders/${order.id}`);
      if (shop && order.status !== 'picked_up')
        points.push({
          ...shop,
          kind: 'restaurant',
          label: `${restaurant.name} (order #${order.id})`,
          onClick: open,
        });
      if (home)
        points.push({
          ...home,
          kind: 'home',
          label: `${customer.name} (order #${order.id})`,
          onClick: open,
        });
      if (rider && rider.lat !== null && rider.lng !== null) {
        const target = order.status === 'picked_up' ? home : shop;
        if (target) lines.push({ from: { lat: rider.lat, lng: rider.lng }, to: target });
      }
    }
    for (const rider of board.riders) {
      if (rider.lat === null || rider.lng === null) continue;
      points.push({
        lat: rider.lat,
        lng: rider.lng,
        kind: 'rider',
        label: `${rider.name}${rider.orderIds.length ? `, orders ${rider.orderIds.map((id) => `#${id}`).join(', ')}` : ', free'}`,
        tag: rider.name.split(' ')[0],
        faded: isStale(rider, Date.now()),
      });
    }
    return { points, lines };
  }, [query.data, navigate]);

  return (
    <section className="panel live-board" aria-labelledby="live-title">
      <div className="section-head">
        <h2 id="live-title">Live orders</h2>
        <span className="muted small">Updates every 5 seconds</span>
      </div>
      <Loadable query={query}>
        {({ board }) => (
          <div className="live-grid">
            <div className="live-map-wrap">
              <Suspense fallback={<Skeleton className="live-map tall" />}>
                <LiveMap
                  className="tall"
                  points={map.points}
                  lines={map.lines}
                  center={{
                    lat: settings.serviceAreaLat,
                    lng: settings.serviceAreaLng,
                  }}
                  label="Live map of orders and riders"
                />
              </Suspense>
              <p className="small muted">Tap a pin to open its order. Faded riders have not sent a location for over 2 minutes.</p>
            </div>
            <div className="live-lists">
              {board.orders.length ? (
                <ul className="live-orders">
                  {board.orders.map((order) => (
                    <LiveOrderCard key={order.id} order={order} now={now} />
                  ))}
                </ul>
              ) : (
                <EmptyState title="No orders in progress" text="New orders appear here the moment they are placed." />
              )}
              <h3 className="live-subtitle">Riders online</h3>
              {board.riders.length ? (
                <ul className="live-riders">
                  {board.riders.map((rider) => (
                    <li key={rider.id} className={isStale(rider, now) ? 'stale' : ''}>
                      <span>
                        <strong>{rider.name}</strong>
                        <span className="muted small block">
                          {rider.status === 'break'
                            ? 'On a break'
                            : rider.status === 'offline'
                              ? 'Offline'
                              : rider.orderIds.length
                                ? `Carrying ${plural(rider.orderIds.length, 'order')}`
                                : 'Free'}
                          {rider.locationUpdatedAt ? `, location ${freshness(rider.locationUpdatedAt, now)}` : ', no location yet'}
                        </span>
                      </span>
                      {rider.phone && (
                        <a className="call-link small" href={`tel:${rider.phone}`} aria-label={`Call ${rider.name}`}>
                          <Phone size={14} aria-hidden="true" /> {rider.phone}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No riders are online.</p>
              )}
            </div>
          </div>
        )}
      </Loadable>
    </section>
  );
}

function LiveOrderCard({ order, now }: { order: LiveOrder; now: number }) {
  const step = latestStep(order);
  const rider = order.rider;
  return (
    <li className={`live-order tone-${orderTone(order.status, Boolean(order.rider))} ${order.warning ? 'attention' : ''}`}>
      <Link to={`/admin/orders/${order.id}`} className="live-order-link">
        <span className="live-order-top">
          <strong>#{order.id}</strong>
          <OrderStatusBadge status={order.status} hasRider={Boolean(order.rider)} />
          <span className="muted small">
            {step.label} at {formatTime(step.at)}
          </span>
        </span>
        <span className="small">
          {order.restaurant.name} to {order.customer.name}, {plural(order.itemCount, 'item')}
        </span>
        {order.warning && (
          <span className="warn-text small">
            <TriangleAlert size={14} aria-hidden="true" /> {order.warning}
          </span>
        )}
      </Link>
      {rider ? (
        <span className="live-order-rider small">
          <span>
            Rider <strong>{rider.name}</strong>
            {rider.locationUpdatedAt ? `, location ${freshness(rider.locationUpdatedAt, now)}` : ''}
          </span>
          {rider.phone && (
            <a className="call-link" href={`tel:${rider.phone}`} aria-label={`Call ${rider.name}`}>
              <Phone size={14} aria-hidden="true" /> {rider.phone}
            </a>
          )}
        </span>
      ) : (
        order.status !== 'placed' && (
          <Link className="small" to={`/admin/orders/${order.id}`}>
            Assign a rider
          </Link>
        )
      )}
    </li>
  );
}
