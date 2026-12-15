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
import type { MapPoint } from '../../components/map/LiveMap.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable, Skeleton } from '../../components/ui/Feedback.tsx';
import { FormError, TextAreaField } from '../../components/ui/Form.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { StarInput } from '../../components/ui/Misc.tsx';
import { formatDateTime, formatTime, timeAgo } from '../../lib/format.ts';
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

function mapPoints(order: OrderDetail): MapPoint[] {
  const points: MapPoint[] = [];
  const { restaurant, address, rider } = order;
  if (restaurant.lat !== null && restaurant.lng !== null) points.push({ lat: restaurant.lat, lng: restaurant.lng, kind: 'restaurant', label: restaurant.name });
  if (address.lat !== null && address.lng !== null) points.push({ lat: address.lat, lng: address.lng, kind: 'home', label: 'Your address' });
  if (rider && rider.lat !== null && rider.lng !== null) points.push({ lat: rider.lat, lng: rider.lng, kind: 'rider', label: rider.name });
  return points;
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
  const points = active ? mapPoints(order) : [];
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
                    <span>Delivery code</span>
                    <strong>{order.deliveryOtp}</strong>
                    <p className="small">Tell the rider this code only when you have your food.</p>
                  </div>
                )}
                {order.rider && (
                  <div className="rider-card">
                    <div>
                      <strong>{order.rider.name}</strong>
                      <span className="muted small">
                        Your delivery rider{order.rider.vehicleNumber ? `, ${order.rider.vehicleNumber}` : ''}
                      </span>
                      {order.rider.lat !== null && order.rider.locationUpdatedAt && (
                        <span className="muted small">Location updated {timeAgo(order.rider.locationUpdatedAt)}</span>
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
              </div>
            </section>
          )}

          {points.length > 1 && (
            <Suspense fallback={<Skeleton className="live-map" />}>
              <LiveMap points={points} />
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
