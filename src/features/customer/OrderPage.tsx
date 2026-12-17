// Live order tracking for the customer.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Phone, RotateCcw } from 'lucide-react';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { isActiveStatus } from '../../../shared/constants.ts';
import type { OrderDetail } from '../../../shared/types.ts';
import { api, ApiError, errorMessage } from '../../api/client.ts';
import { BillSummary } from '../../components/food/BillSummary.tsx';
import { statusHeadline, TiffinTracker } from '../../components/food/TiffinTracker.tsx';
import { VegMark } from '../../components/food/VegMark.tsx';
import type { MapLine, MapPoint } from '../../components/map/LiveMap.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable, Skeleton } from '../../components/ui/Feedback.tsx';
import { FormError, TextAreaField, TextField } from '../../components/ui/Form.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { StarInput } from '../../components/ui/Misc.tsx';
import { formatDateTime, formatTime, freshness } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useCart } from '../../state/cart.tsx';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { addressText } from './AddressDialog.tsx';
import { reorderLines } from './reorder.ts';

const LiveMap = lazy(() => import('../../components/map/LiveMap.tsx'));

export default function OrderPage() {
  const { id = '' } = useParams();
  const { settings } = useConfig();
  const query = useQuery({
    queryKey: ['order', Number(id)],
    queryFn: () => api.get<{ order: OrderDetail }>(`/me/orders/${Number(id) || 0}`),
    refetchInterval: (q) => (q.state.data && isActiveStatus(q.state.data.order.status) ? 6000 : false),
  });
  usePageTitle(`Order #${id}`, settings.appName);

  if (query.error instanceof ApiError && query.error.status === 404) {
    return <EmptyState title="Order not found" action={<Link className={buttonClass()} to="/orders">My orders</Link>} />;
  }
  return <Loadable query={query}>{({ order }) => <Order order={order} />}</Loadable>;
}

/** Before pickup: the restaurant and your home. After pickup: the rider, heading to your home. */
function mapView(order: OrderDetail): { points: MapPoint[]; lines: MapLine[] } {
  const points: MapPoint[] = [];
  const lines: MapLine[] = [];
  const { restaurant, address, rider } = order;
  const home = address.lat !== null && address.lng !== null ? { lat: address.lat, lng: address.lng } : null;
  if (restaurant.lat !== null && restaurant.lng !== null && order.status !== 'picked_up') {
    points.push({
      lat: restaurant.lat,
      lng: restaurant.lng,
      kind: 'restaurant',
      label: restaurant.name,
    });
  }
  if (home) points.push({ ...home, kind: 'home', label: 'Your address' });
  if (rider && rider.lat !== null && rider.lng !== null) {
    points.push({
      lat: rider.lat,
      lng: rider.lng,
      kind: 'rider',
      label: rider.name,
      tag: rider.name.split(' ')[0],
    });
    if (home) lines.push({ from: { lat: rider.lat, lng: rider.lng }, to: home });
  }
  return { points, lines };
}

function Order({ order }: { order: OrderDetail }) {
  const money = useMoney();
  const { settings } = useConfig();
  const client = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const cart = useCart();
  const [cancelling, setCancelling] = useState(false);
  const [confirmReorder, setConfirmReorder] = useState(false);
  const active = isActiveStatus(order.status);
  const view = active ? mapView(order) : { points: [], lines: [] };
  const expected = new Date(Date.parse(order.placedAt) + order.etaMinutes * 60_000);

  const update = (data: { order: OrderDetail }) => {
    client.setQueryData(['order', order.id], data);
    void client.invalidateQueries({ queryKey: ['orders'] });
  };

  const reorder = useMutation({
    mutationFn: () => reorderLines(order),
    onSuccess: ({ restaurant, lines, skipped }) => {
      if (!lines.length) {
        toast.error('None of these dishes are available right now.');
        return;
      }
      cart.replace(restaurant, lines);
      if (skipped) toast.info('Some dishes are no longer available, so they were left out.');
      navigate('/cart');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <div className="order-page">
      <header className="page-header">
        <div>
          <h1>{statusHeadline(order)}</h1>
          <p>
            Order #{order.id} from <Link to={`/r/${order.restaurant.slug}`}>{order.restaurant.name}</Link>, {formatDateTime(order.placedAt)}
          </p>
          {active && order.status !== 'picked_up' && <p className="muted">Expected by {formatTime(expected.toISOString())}</p>}
          {(order.status === 'cancelled' || order.status === 'rejected') && order.cancelReason && <p className="notice notice-red">{order.cancelReason}</p>}
        </div>
      </header>

      <div className="checkout-columns">
        <div className="stack">
          {order.status !== 'cancelled' && order.status !== 'rejected' && (
            <section className="panel tracking">
              <TiffinTracker order={order} />
              <div className="stack">
                {order.deliveryOtp && (
                  <div className="otp-card">
                    <span>Your delivery code</span>
                    <strong>{order.deliveryOtp}</strong>
                    <p className="small">The rider types this code to finish the delivery. Tell it only when you have your food.</p>
                  </div>
                )}
                {order.rider && (
                  <div className="rider-card">
                    <div>
                      <strong>{order.rider.name}</strong>
                      <span className="muted small">Your delivery rider{order.rider.vehicleNumber ? `, ${order.rider.vehicleNumber}` : ''}</span>
                      <span className="small">{riderLine(order)}</span>
                      {order.rider.lat !== null && order.rider.locationUpdatedAt && (
                        <span className="muted small">Location updated {freshness(order.rider.locationUpdatedAt)}</span>
                      )}
                    </div>
                    {order.rider.phone && (
                      <a className={buttonClass({ variant: 'secondary', size: 'sm' })} href={`tel:${order.rider.phone}`}>
                        <Phone size={16} aria-hidden="true" /> Call
                      </a>
                    )}
                  </div>
                )}
                {active && order.restaurant.phone && (
                  <a className="small" href={`tel:${order.restaurant.phone}`}>
                    Call the restaurant
                  </a>
                )}
                {order.status === 'placed' && (
                  <Button variant="ghost" size="sm" onClick={() => setCancelling(true)}>
                    Cancel order
                  </Button>
                )}
                {order.status === 'picked_up' && <ConfirmWithRiderCode order={order} onDone={update} />}
              </div>
            </section>
          )}

          {view.points.length > 1 && (
            <Suspense fallback={<Skeleton className="live-map" />}>
              <LiveMap points={view.points} lines={view.lines} label="Where your order is" />
            </Suspense>
          )}

          {order.status === 'delivered' && <ReviewSection order={order} onSaved={update} />}
        </div>

        <aside className="panel summary stack">
          <h2>Order details</h2>
          <ul className="summary-lines">
            {order.items.map((item, index) => (
              <li key={index}>
                <span>
                  <VegMark veg={item.isVeg} /> {item.quantity} × {item.name}
                  {item.options.length > 0 && <span className="muted small block">{item.options.join(', ')}</span>}
                </span>
                <span>{money(item.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <BillSummary bill={order.bill} couponCode={order.couponCode} totalLabel={order.paymentStatus === 'paid' ? 'Paid' : 'To pay'} />
          {order.paymentStatus !== 'paid' && active && <p className="small">Cash on delivery: keep {money(order.bill.total)} ready.</p>}
          <div>
            <strong>Delivering to</strong>
            <p className="muted small">{addressText(order.address)}</p>
          </div>
          {order.instructions && (
            <div>
              <strong>Your note</strong>
              <p className="muted small">{order.instructions}</p>
            </div>
          )}
          {!active && (
            <Button variant="secondary" icon={<RotateCcw size={16} />} loading={reorder.isPending} onClick={() => (cart.cart ? setConfirmReorder(true) : reorder.mutate())}>
              Order again
            </Button>
          )}
          {settings.supportPhone && (
            <p className="small muted">
              Problem with this order? Call <a href={`tel:${settings.supportPhone}`}>{settings.supportPhone}</a>
            </p>
          )}
        </aside>
      </div>

      {cancelling && (
        <ConfirmDialog
          title="Cancel this order?"
          message="You can cancel only until the restaurant accepts it."
          confirmLabel="Cancel order"
          danger
          onClose={() => setCancelling(false)}
          onConfirm={async () => {
            try {
              update(await api.post<{ order: OrderDetail }>(`/me/orders/${order.id}/cancel`));
              toast.success('Order cancelled');
            } finally {
              void client.invalidateQueries({ queryKey: ['order', order.id] });
            }
          }}
        />
      )}
      {confirmReorder && (
        <ConfirmDialog
          title="Replace your cart?"
          message={`Your cart has dishes from ${cart.cart?.restaurant.name}. Ordering again replaces them.`}
          confirmLabel="Replace cart"
          onClose={() => setConfirmReorder(false)}
          onConfirm={() => reorder.mutate()}
        />
      )}
    </div>
  );
}

/** What the rider is doing now, in a few words. */
function riderLine(order: OrderDetail): string {
  const first = order.rider!.name.split(' ')[0];
  if (order.status === 'delivered') return `${first} delivered your order`;
  if (order.status === 'cancelled' || order.status === 'rejected') return `${first} was your rider`;
  if (order.status === 'picked_up') {
    return order.milestones.reachedCustomerAt ? `${first} is at your door` : `${first} is on the way with your food`;
  }
  return order.milestones.reachedRestaurantAt ? `${first} is at the restaurant` : `${first} is heading to the restaurant`;
}

/** If the rider cannot type the customer's code, the customer types the rider's code instead. */
function ConfirmWithRiderCode({ order, onDone }: { order: OrderDetail; onDone: (data: { order: OrderDetail }) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const confirm = useMutation({
    mutationFn: () => api.post<{ order: OrderDetail }>(`/me/orders/${order.id}/confirm-delivery`, { code }),
    onSuccess: (data) => {
      onDone(data);
      toast.success('Delivery confirmed. Enjoy your meal!');
    },
  });
  if (!open) {
    return (
      <button type="button" className="link-button small" onClick={() => setOpen(true)}>
        Rider cannot enter your code? Enter the rider's code
      </button>
    );
  }
  return (
    <form
      className="otp-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        confirm.mutate();
      }}
    >
      <TextField
        label="Rider's code"
        hint="Ask the rider for the 4-digit code in their app. Enter it only when you have your food."
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
      />
      <FormError message={confirm.isError ? errorMessage(confirm.error) : null} />
      <Button type="submit" block disabled={code.length !== 4} loading={confirm.isPending}>
        I have my food
      </Button>
    </form>
  );
}

function ReviewSection({ order, onSaved }: { order: OrderDetail; onSaved: (data: { order: OrderDetail }) => void }) {
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [riderRating, setRiderRating] = useState(0);
  const [comment, setComment] = useState('');
  const save = useMutation({
    mutationFn: () => api.post<{ order: OrderDetail }>(`/me/orders/${order.id}/review`, { rating, riderRating: riderRating || null, comment }),
    onSuccess: (data) => {
      onSaved(data);
      toast.success('Thanks for your rating');
    },
  });

  if (order.review) {
    return (
      <section className="panel">
        <h2>Your rating</h2>
        <p>
          Food: {order.review.rating} of 5{order.review.riderRating ? `, delivery: ${order.review.riderRating} of 5` : ''}
        </p>
        {order.review.comment && <p className="muted">{order.review.comment}</p>}
      </section>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (rating) save.mutate();
  };

  return (
    <form className="panel stack" onSubmit={submit}>
      <h2>How was it?</h2>
      <div className="rate-row">
        <span>Food from {order.restaurant.name}</span>
        <StarInput label="Food rating" value={rating} onChange={setRating} />
      </div>
      {order.rider && (
        <div className="rate-row">
          <span>Delivery by {order.rider.name.split(' ')[0]}</span>
          <StarInput label="Delivery rating" value={riderRating} onChange={setRiderRating} />
        </div>
      )}
      <TextAreaField label="Tell others about the food" optional rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
      <FormError message={save.isError ? errorMessage(save.error) : null} />
      <Button type="submit" disabled={!rating} loading={save.isPending}>
        Submit rating
      </Button>
    </form>
  );
}
