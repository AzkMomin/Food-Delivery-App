// The front of the admin dashboard. First the orders to give to riders, next to every rider
// with their orders, phone and location; then the live map with the delivery zone.
import { useQuery } from '@tanstack/react-query';
import { TriangleAlert, UserRoundCog } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { canAssignRider, LIMITS } from '../../../shared/constants.ts';
import type { LiveBoard as Board, LiveOrder, LiveRider } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import type { MapLine, MapPoint } from '../../components/map/LiveMap.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable, AdminStatusBadge, Skeleton } from '../../components/ui/Feedback.tsx';
import { formatTime, plural } from '../../lib/format.ts';
import { useNow } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { ApprovalButtons, useRefreshOrders } from './ApprovalButtons.tsx';
import { AssignRiderDialog } from './AssignRiderDialog.tsx';
import { RiderFacts } from './RiderFacts.tsx';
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
    [m.acceptedAt, order.status === 'accepted' ? '' : 'Accepted'], // the badge may already say it
    [m.approvedAt, 'Sent to the restaurant'],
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
    refetchInterval: 10_000,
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
          label: `${restaurant.name} (order #${order.orderNo})`,
          onClick: open,
        });
      if (home)
        points.push({
          ...home,
          kind: 'home',
          label: `${customer.name} (order #${order.orderNo})`,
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
        label: `${rider.name}${rider.status === 'offline' ? ', offline' : rider.orders.length ? `, ${plural(rider.orders.length, 'order')}` : ', free'}`,
        tag: rider.name.split(' ')[0],
        faded: rider.status === 'offline' || isStale(rider, Date.now()),
        heading: rider.status === 'offline' || isStale(rider, Date.now()) ? null : rider.heading,
        onClick: () => navigate(`/admin/riders/${rider.id}`),
      });
    }
    return { points, lines };
  }, [query.data, navigate]);

  const [assigning, setAssigning] = useState<LiveOrder | null>(null);
  const refresh = useRefreshOrders();

  return (
    <Loadable query={query}>
      {({ board }) => {
        // Orders to approve come first, then orders that need a rider.
        const approve = board.orders.filter((o) => o.status === 'pending');
        const waiting = board.orders.filter((o) => !o.rider && canAssignRider(o.status));
        const orders = [...approve, ...waiting, ...board.orders.filter((o) => !approve.includes(o) && !waiting.includes(o))];
        const online = board.riders.filter((r) => r.status === 'online').length;
        return (
          <div className="stack">
            <section className="panel" aria-labelledby="assign-title">
              <div className="section-head">
                <h2 id="assign-title">Assign orders</h2>
                {approve.length > 0 && <Badge tone="amber">{plural(approve.length, 'order')} to approve</Badge>}
                {waiting.length > 0 && <Badge tone="red">{plural(waiting.length, 'order')} without a rider</Badge>}
              </div>
              <div className="live-grid">
                <div className="live-lists">
                  <h3 className="live-subtitle">Orders in progress ({orders.length})</h3>
                  {orders.length ? (
                    <ul className="live-orders">
                      {orders.map((order) => (
                        <LiveOrderCard key={order.id} order={order} onAssign={() => setAssigning(order)} />
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="No orders in progress" text="New orders appear here the moment they are placed." />
                  )}
                </div>
                <div className="live-lists">
                  <h3 className="live-subtitle">
                    Riders ({online} online, {board.riders.length} in all)
                  </h3>
                  {board.riders.length ? (
                    <ul className="live-riders">
                      {board.riders.map((rider) => (
                        <li key={rider.id} className={`rider-line ${rider.status === 'offline' ? 'blocked' : ''}`}>
                          <RiderFacts rider={rider} now={now} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">No riders yet. They appear here once you approve them under Riders.</p>
                  )}
                </div>
              </div>
            </section>

            <section className="panel" aria-labelledby="live-title">
              <div className="section-head">
                <h2 id="live-title">Live map</h2>
                <span className="muted small">Updates every 10 seconds</span>
              </div>
              <Suspense fallback={<Skeleton className="live-map tall" />}>
                <LiveMap
                  className="tall"
                  points={map.points}
                  lines={map.lines}
                  center={{ lat: settings.serviceAreaLat, lng: settings.serviceAreaLng }}
                  area={settings}
                  label="Live map of orders and riders"
                />
              </Suspense>
              <p className="small muted">
                The red line is the delivery zone. The arrow on a rider shows which way they are going. Tap a pin to open it. Faded riders are offline
                or have not sent a location for over 2 minutes: the pin shows where they were last.
              </p>
            </section>
            {assigning && (
              <AssignRiderDialog
                orderId={assigning.id}
                orderNo={assigning.orderNo}
                currentRiderId={assigning.rider?.id ?? null}
                onClose={() => setAssigning(null)}
                onDone={refresh}
              />
            )}
          </div>
        );
      }}
    </Loadable>
  );
}

function LiveOrderCard({ order, onAssign }: { order: LiveOrder; onAssign: () => void }) {
  const step = latestStep(order);
  const rider = order.rider;
  return (
    <li className={`live-order tone-${orderTone(order.status, Boolean(order.rider))} ${order.warning ? 'attention' : ''}`}>
      <Link to={`/admin/orders/${order.id}`} className="live-order-link">
        <span className="live-order-top">
          <strong>#{order.orderNo}</strong>
          <AdminStatusBadge status={order.status} hasRider={Boolean(order.rider)} />
          <span className="muted small">{`${step.label} at ${formatTime(step.at)}`.trim()}</span>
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
      <span className="live-order-rider small">
        <span>
          {rider ? (
            <>
              Rider <strong>{rider.name}</strong>
            </>
          ) : order.status === 'placed' ? (
            'You can assign a rider after the restaurant accepts'
          ) : order.status === 'pending' ? (
            'Approve it to send it to the restaurant'
          ) : (
            'No rider yet'
          )}
        </span>
        {order.status === 'pending' && <ApprovalButtons id={order.id} orderNo={order.orderNo} />}
        {canAssignRider(order.status) && order.status !== 'picked_up' && (
          <Button size="sm" variant={rider ? 'secondary' : 'primary'} icon={<UserRoundCog size={15} />} onClick={onAssign}>
            {rider ? 'Change rider' : 'Assign'}
          </Button>
        )}
      </span>
    </li>
  );
}
