// One order for admins: where it is now, every step with its time, the rider's
// live location and path, the codes, and assigning or changing the rider.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MapPinned, Phone, RefreshCw, TriangleAlert, UserRoundCog } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ADMIN_STATUS_LABELS,
  DELIVERY_METHOD_LABELS,
  canAssignRider,
  isActiveStatus,
  LIMITS,
  ORDER_STATUSES,
  ORDER_TRANSITIONS,
  PICKUP_METHOD_LABELS,
  STATUS_LABELS,
  type OrderStatus,
} from '../../../shared/constants.ts';
import type { OrderDetail, OrderEvent } from '../../../shared/types.ts';
import { api, ApiError, errorMessage } from '../../api/client.ts';
import { BillSummary } from '../../components/food/BillSummary.tsx';
import { Milestones } from '../../components/food/Milestones.tsx';
import { VegMark } from '../../components/food/VegMark.tsx';
import type { MapLine, MapPoint } from '../../components/map/LiveMap.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable, AdminStatusBadge, Skeleton } from '../../components/ui/Feedback.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { duration, formatDateTime, formatTime, freshness } from '../../lib/format.ts';
import { useNow, usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { addressText } from '../customer/AddressDialog.tsx';
import { ApprovalButtons } from './ApprovalButtons.tsx';
import { AssignRiderDialog } from './AssignRiderDialog.tsx';
import { orderTone } from '../../lib/orderTone.ts';

const LiveMap = lazy(() => import('../../components/map/LiveMap.tsx'));

const ACTION_LABELS: Partial<Record<OrderStatus, string>> = {
  accepted: 'Accept for the restaurant',
  preparing: 'Mark as cooking',
  ready: 'Mark food ready',
  picked_up: 'Mark picked up',
  delivered: 'Mark delivered',
  cancelled: 'Cancel order',
  rejected: 'Reject order',
};

export default function AdminOrderPage() {
  const { id = '' } = useParams();
  const { settings } = useConfig();
  const orderId = Number(id) || 0;
  const query = useQuery({
    queryKey: ['admin-order', orderId],
    queryFn: () => api.get<{ order: OrderDetail }>(`/admin/orders/${orderId}`),
    refetchInterval: (q) => (q.state.data && isActiveStatus(q.state.data.order.status) ? 8000 : false),
  });
  usePageTitle(`Order #${query.data?.order.orderNo ?? ''}`, settings.appName);
  if (query.error instanceof ApiError && query.error.status === 404) {
    return <EmptyState title="Order not found" action={<Link to="/admin/orders">All orders</Link>} />;
  }
  return <Loadable query={query}>{({ order }) => <OrderView order={order} refreshing={query.isFetching} />}</Loadable>;
}

/** What is happening now, in one line. */
function nowLine(order: OrderDetail): string {
  const m = order.milestones;
  const rider = order.rider?.name.split(' ')[0];
  switch (order.status) {
    case 'pending':
      return 'New order. Approve it to send it to the restaurant.';
    case 'placed':
      return 'Approved. Waiting for the restaurant to accept.';
    case 'accepted':
    case 'preparing':
    case 'ready':
      if (!order.rider) return order.status === 'ready' ? 'Food is ready. Assign a rider.' : 'Restaurant is working on it. Assign a rider.';
      return m.reachedRestaurantAt ? `${rider} is at the restaurant, waiting for the food.` : `${rider} is heading to the restaurant.`;
    case 'picked_up':
      return m.reachedCustomerAt ? `${rider} is at the customer's door.` : `${rider} has the food and is heading to the customer.`;
    case 'delivered':
      return m.deliveredAt
        ? `Delivered at ${formatTime(m.deliveredAt)}, ${duration(m.placedAt, m.deliveredAt)} after the order was placed.`
        : 'Delivered.';
    default:
      return order.cancelReason || STATUS_LABELS[order.status];
  }
}

function mapOf(order: OrderDetail): { points: MapPoint[]; lines: MapLine[] } {
  const points: MapPoint[] = [];
  const lines: MapLine[] = [];
  const { restaurant, address, rider } = order;
  const shop = restaurant.lat !== null && restaurant.lng !== null ? { lat: restaurant.lat, lng: restaurant.lng } : null;
  const home = address.lat !== null && address.lng !== null ? { lat: address.lat, lng: address.lng } : null;
  if (shop)
    points.push({
      ...shop,
      kind: 'restaurant',
      label: restaurant.name,
      tag: 'Restaurant',
    });
  if (home)
    points.push({
      ...home,
      kind: 'home',
      label: order.customer.name,
      tag: 'Customer',
    });
  const here = rider && rider.lat !== null && rider.lng !== null ? { lat: rider.lat, lng: rider.lng } : null;
  // A finished order shows its path, not where the rider happens to be now.
  if (here && rider && isActiveStatus(order.status)) {
    const stale = !rider.locationUpdatedAt || Date.now() - Date.parse(rider.locationUpdatedAt) > LIMITS.riderLocationMaxAgeSeconds * 1000;
    points.push({
      ...here,
      kind: 'rider',
      label: rider.name,
      tag: rider.name.split(' ')[0],
      faded: stale,
      heading: stale ? null : rider.heading,
    });
    const next = order.status === 'picked_up' ? home : shop;
    if (next) lines.push({ from: here, to: next });
  }
  if (order.assignedFrom)
    points.push({
      ...order.assignedFrom,
      kind: 'origin',
      label: 'Where the rider was when assigned',
    });
  return { points, lines };
}

function OrderView({ order, refreshing }: { order: OrderDetail; refreshing: boolean }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const now = useNow(15_000);
  const [assigning, setAssigning] = useState(false);
  const [asking, setAsking] = useState<OrderStatus | null>(null);
  const active = isActiveStatus(order.status);
  const next = ORDER_STATUSES.filter((s) => ORDER_TRANSITIONS[order.status][s]?.includes(user!.role));
  const view = mapOf(order);
  const events = [...order.events].reverse(); // newest first

  const refresh = () =>
    Promise.all(['admin-order', 'admin-orders', 'admin-overview', 'admin-live'].map((key) => client.invalidateQueries({ queryKey: [key] })));
  const setStatus = useMutation({
    mutationFn: (status: OrderStatus) => api.post(`/admin/orders/${order.id}/status`, { status }),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });
  const needsReason = (s: OrderStatus) => s === 'cancelled' || s === 'rejected' || s === 'picked_up' || s === 'delivered';

  return (
    <div className="stack admin-order">
      <Link to="/admin/orders" className="back-link small">
        <ArrowLeft size={16} aria-hidden="true" /> All orders
      </Link>
      <header className="admin-order-head">
        <div>
          <h1>Order #{order.orderNo}</h1>
          <p className="muted">
            Placed {formatDateTime(order.placedAt)}, {order.paymentMethod === 'cod' ? 'cash on delivery' : order.paymentMethod}
            {order.paymentStatus === 'paid' ? ', paid' : ''}
          </p>
        </div>
        <span className="row-actions">
          {refreshing && <RefreshCw size={16} className="spin muted" aria-label="Updating" />}
          <AdminStatusBadge status={order.status} hasRider={Boolean(order.rider)} />
        </span>
      </header>

      <section className={`now-card tone-${orderTone(order.status, Boolean(order.rider))}`} aria-live="polite">
        <span className="now-label">Now</span>
        <strong>{ADMIN_STATUS_LABELS[order.status]}</strong>
        <p>{nowLine(order)}</p>
        {order.status === 'pending' && <ApprovalButtons id={order.id} orderNo={order.orderNo} />}
        {order.rider?.locationUpdatedAt && active && (
          <p className="small">
            Rider location updated {freshness(order.rider.locationUpdatedAt, now)}
            {Date.now() - Date.parse(order.rider.locationUpdatedAt) > LIMITS.riderLocationMaxAgeSeconds * 1000 && (
              <span className="warn-text">
                {' '}
                <TriangleAlert size={14} aria-hidden="true" /> location is old: the rider's app may be closed or location off
              </span>
            )}
          </p>
        )}
      </section>

      <div className="admin-order-grid">
        <div className="stack">
          {view.points.length > 0 && (
            <Suspense fallback={<Skeleton className="live-map tall" />}>
              <LiveMap
                className="tall"
                points={view.points}
                lines={view.lines}
                trail={order.assignedFrom ? [order.assignedFrom, ...(order.trail ?? [])] : (order.trail ?? [])}
                label="Order map"
              />
            </Suspense>
          )}
          <p className="map-legend small muted">
            Solid blue line: the path the rider took. Dashed line: where the rider is heading. Blue dot: where the rider was when assigned.
          </p>

          <section className="panel">
            <h2>Every update</h2>
            <ul className="timeline newest-first">
              {events.map((event, index) => (
                <TimelineRow key={index} event={event} first={index === 0} />
              ))}
            </ul>
          </section>
        </div>

        <aside className="stack">
          <section className="panel">
            <h2>Milestones</h2>
            <Milestones milestones={order.milestones} cancelled={order.status === 'cancelled' || order.status === 'rejected'} />
            {(order.pickupMethod || order.deliveryMethod) && (
              <ul className="method-list small muted">
                {order.pickupMethod && <li>Pickup: {PICKUP_METHOD_LABELS[order.pickupMethod]}</li>}
                {order.deliveryMethod && <li>Delivery: {DELIVERY_METHOD_LABELS[order.deliveryMethod]}</li>}
              </ul>
            )}
          </section>

          <section className="panel stack tight">
            <div className="section-head">
              <h2>Rider</h2>
              {canAssignRider(order.status) && (
                <Button
                  size="sm"
                  variant={order.rider ? 'secondary' : 'primary'}
                  icon={<UserRoundCog size={16} />}
                  onClick={() => setAssigning(true)}
                >
                  {order.rider ? 'Change rider' : 'Assign rider'}
                </Button>
              )}
            </div>
            {order.rider ? (
              <div className="person">
                <strong>{order.rider.name}</strong>
                <Link to={`/admin/riders/${order.rider.id}`}>Live location and activity</Link>
                {order.rider.vehicleNumber && <span className="muted small">{order.rider.vehicleNumber}</span>}
                {order.rider.phone && (
                  <a className="call-link" href={`tel:${order.rider.phone}`}>
                    <Phone size={15} aria-hidden="true" /> {order.rider.phone}
                  </a>
                )}
                {order.rider.lat !== null && order.rider.lng !== null && (
                  <a className="small" href={`https://www.google.com/maps?q=${order.rider.lat},${order.rider.lng}`} target="_blank" rel="noreferrer">
                    <MapPinned size={14} aria-hidden="true" /> Open rider's location in Google Maps
                  </a>
                )}
              </div>
            ) : (
              <p className="muted">
                {order.status === 'pending' || order.status === 'placed'
                  ? 'You can assign a rider after the restaurant accepts.'
                  : active
                    ? 'No rider yet.'
                    : 'No rider.'}
              </p>
            )}
          </section>

          <section className="panel stack tight">
            <h2>Restaurant</h2>
            <div className="person">
              <strong>{order.restaurant.name}</strong>
              <span className="muted small">
                {order.restaurant.address}, {order.restaurant.city}
              </span>
              {order.restaurant.phone && (
                <a className="call-link" href={`tel:${order.restaurant.phone}`}>
                  <Phone size={15} aria-hidden="true" /> {order.restaurant.phone}
                </a>
              )}
            </div>
          </section>

          <section className="panel stack tight">
            <h2>Customer</h2>
            <div className="person">
              <strong>{order.customer.name}</strong>
              <span className="muted small">{addressText(order.address)}</span>
              {(order.address.phone || order.customer.phone) && (
                <a className="call-link" href={`tel:${order.address.phone || order.customer.phone}`}>
                  <Phone size={15} aria-hidden="true" /> {order.address.phone || order.customer.phone}
                </a>
              )}
            </div>
          </section>

          {active && order.needsCodes && (
            <section className="panel stack tight">
              <h2>Codes</h2>
              <p className="muted small">For helping on the phone. Each side should see only its own code in the app.</p>
              <dl className="code-list">
                <div>
                  <dt>Customer's delivery code</dt>
                  <dd>{order.deliveryOtp ?? '—'}</dd>
                </div>
                <div>
                  <dt>Restaurant's pickup code</dt>
                  <dd>{order.pickupCode ?? '—'}</dd>
                </div>
                <div>
                  <dt>Rider's code</dt>
                  <dd>{order.riderCode ?? '—'}</dd>
                </div>
              </dl>
            </section>
          )}

          <section className="panel">
            <h2>Items</h2>
            <ul className="ticket-items">
              {order.items.map((item, index) => (
                <li key={index}>
                  <span className="qty">{item.quantity} ×</span>
                  <span>
                    <VegMark veg={item.isVeg} /> {item.name}
                    {item.options.length > 0 && <span className="muted small block">{item.options.join(', ')}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {order.instructions && <p className="ticket-note">{order.instructions}</p>}
            <BillSummary bill={order.bill} couponCode={order.couponCode} />
          </section>

          {next.length > 0 && order.status !== 'pending' && (
            <section className="panel stack tight">
              <h2>Admin actions</h2>
              <p className="muted small">The restaurant and the rider normally do these steps. Mark them here only when they cannot.</p>
              <div className="row-actions wrap">
                {next.map((status) => (
                  <Button
                    key={status}
                    size="sm"
                    variant={status === 'cancelled' || status === 'rejected' ? 'ghost' : 'secondary'}
                    loading={setStatus.isPending && setStatus.variables === status}
                    onClick={() => (needsReason(status) ? setAsking(status) : setStatus.mutate(status))}
                  >
                    {ACTION_LABELS[status] ?? STATUS_LABELS[status]}
                  </Button>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      {assigning && (
        <AssignRiderDialog
          orderId={order.id}
          orderNo={order.orderNo}
          currentRiderId={order.rider?.id ?? null}
          onClose={() => setAssigning(false)}
          onDone={refresh}
        />
      )}
      {asking && (
        <ConfirmDialog
          title={`${ACTION_LABELS[asking]} for order #${order.orderNo}?`}
          message={
            asking === 'delivered' || asking === 'picked_up'
              ? 'Use this only when the rider cannot do it in the app. Your reason is saved in the order history.'
              : 'The customer will see your reason.'
          }
          reasonLabel="Reason"
          confirmLabel={ACTION_LABELS[asking]!}
          danger={asking === 'cancelled' || asking === 'rejected'}
          onClose={() => setAsking(null)}
          onConfirm={async (reason) => {
            await api.post(`/admin/orders/${order.id}/status`, {
              status: asking,
              reason,
            });
            await refresh();
          }}
        />
      )}
    </div>
  );
}

function TimelineRow({ event, first }: { event: OrderEvent; first: boolean }) {
  const wrong = event.kind === 'wrong_code';
  return (
    <li className={`${first ? 'latest' : ''} kind-${event.kind}`}>
      <span className="muted nowrap">{formatTime(event.at)}</span>
      <span>
        <strong>
          {wrong && <TriangleAlert size={14} aria-hidden="true" />} {event.note || STATUS_LABELS[event.status]}
        </strong>
        {first && <Badge tone="blue">Latest</Badge>}
        <span className="muted small block">
          {event.by}
          {event.lat !== null && event.lng !== null && (
            <>
              {event.by ? ', ' : ''}
              <a href={`https://www.google.com/maps?q=${event.lat},${event.lng}`} target="_blank" rel="noreferrer">
                see where the rider was
              </a>
            </>
          )}
        </span>
      </span>
    </li>
  );
}
