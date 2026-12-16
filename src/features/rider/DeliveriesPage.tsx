// The rider's home screen: go online, take orders, deliver them.
import { Capacitor } from '@capacitor/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Coffee, LifeBuoy, MapPin, Navigation, Phone, Store } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { LIMITS, type RiderStatus } from '../../../shared/constants.ts';
import type { OrderDetail, RiderJob } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { VegMark } from '../../components/food/VegMark.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable, OrderStatusBadge } from '../../components/ui/Feedback.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { formatDistance, formatTime, plural, timeAgo } from '../../lib/format.ts';
import { directionsUrl } from '../../lib/geo.ts';
import { useNow, usePageTitle } from '../../lib/hooks.ts';
import { playChime, unlockSound } from '../../lib/sound.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { addressText } from '../customer/AddressDialog.tsx';
import { useRiderContext } from './RiderLayout.tsx';
import { useRiderProfile, useSetRiderStatus } from './useRider.ts';

export default function DeliveriesPage() {
  const { pending } = useRiderContext();
  const { settings } = useConfig();
  usePageTitle('Deliveries', settings.appName);
  return pending ? <>{pending}</> : <Deliveries />;
}

function Deliveries() {
  const { position } = useRiderContext();
  const profile = useRiderProfile();
  const setStatus = useSetRiderStatus(position);
  const status = profile.data?.profile.status ?? 'offline';
  const online = status === 'online';

  const active = useQuery({
    queryKey: ['rider-active'],
    queryFn: () => api.get<{ orders: OrderDetail[] }>('/rider/orders/active'),
    refetchInterval: 8000,
  });
  const jobs = useQuery({
    queryKey: ['rider-jobs'],
    queryFn: () => api.get<{ jobs: RiderJob[] }>('/rider/orders/available'),
    refetchInterval: 8000,
    refetchIntervalInBackground: true,
    enabled: online,
  });
  useNewJobAlert(online ? jobs.data?.jobs : undefined);
  const activeCount = active.data?.orders.length ?? 0;
  const busy = setStatus.isPending || !profile.data;

  return (
    <div className="stack">
      <section className={`online-card ${status === 'online' ? 'on' : status === 'break' ? 'paused' : ''}`}>
        <div>
          <h1>{status === 'online' ? 'You are online' : status === 'break' ? 'You are on a break' : 'You are offline'}</h1>
          <StatusLine status={status} breakStartedAt={profile.data?.profile.breakStartedAt ?? null} />
        </div>
        <div className="online-actions">
          {status === 'offline' && (
            <Button size="lg" onClick={() => setStatus.mutate('online')} loading={busy && setStatus.variables === 'online'} disabled={busy}>
              Go online
            </Button>
          )}
          {status === 'online' && (
            <>
              <Button
                variant="secondary"
                icon={<Coffee size={17} aria-hidden="true" />}
                onClick={() => setStatus.mutate('break')}
                disabled={busy || activeCount > 0}
                loading={busy && setStatus.variables === 'break'}
              >
                Take a break
              </Button>
              <Button variant="ghost" onClick={() => setStatus.mutate('offline')} disabled={busy || activeCount > 0}>
                Go offline
              </Button>
            </>
          )}
          {status === 'break' && (
            <>
              <Button onClick={() => setStatus.mutate('online')} loading={busy && setStatus.variables === 'online'} disabled={busy}>
                End break
              </Button>
              <Button variant="ghost" onClick={() => setStatus.mutate('offline')} disabled={busy}>
                Go offline
              </Button>
            </>
          )}
        </div>
        {status === 'online' && activeCount > 0 && <p className="online-note">Finish your current delivery to take a break or go offline.</p>}
      </section>

      <Loadable query={active}>
        {({ orders }) => (
          <>
            {orders.map((order) => (
              <ActiveDelivery key={order.id} order={order} />
            ))}
          </>
        )}
      </Loadable>

      {status === 'break' && activeCount === 0 && (
        <EmptyState title="Enjoy your break" text="New orders are paused. Tap End break when you are ready to deliver again." />
      )}

      {online && (
        <section className="stack">
          <h2>Orders near you</h2>
          {activeCount >= LIMITS.maxActiveDeliveriesPerRider ? (
            <p className="notice">Finish a delivery to take another one.</p>
          ) : (
            <Loadable query={jobs}>
              {({ jobs }) =>
                jobs.length ? (
                  <>
                    {jobs.map((job) => (
                      <JobCard key={job.id} job={job} />
                    ))}
                  </>
                ) : (
                  <EmptyState title="No orders waiting" text="New orders appear here by themselves. Stay online." />
                )
              }
            </Loadable>
          )}
        </section>
      )}
    </div>
  );
}

function StatusLine({ status, breakStartedAt }: { status: RiderStatus; breakStartedAt: string | null }) {
  const now = useNow(30_000);
  if (status === 'break' && breakStartedAt) {
    const minutes = Math.max(0, Math.floor((now - new Date(breakStartedAt).getTime()) / 60_000));
    return (
      <p>
        Since {formatTime(breakStartedAt)}, {minutes < 1 ? 'just now' : plural(minutes, 'minute')}. New orders are paused.
      </p>
    );
  }
  if (status !== 'online') return <p>Go online to start getting orders.</p>;
  return (
    <p>
      {Capacitor.isNativePlatform()
        ? 'Location on, even with your phone locked. New orders near you show up below while the app is open.'
        : 'Location on. New orders near you show up below. Keep this page open.'}
    </p>
  );
}

/** A short chime when a new order shows up. */
function useNewJobAlert(jobs: RiderJob[] | undefined) {
  const known = useRef<Set<number> | null>(null);
  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);
  useEffect(() => {
    if (!jobs) return;
    if (known.current && jobs.some((job) => !known.current!.has(job.id))) playChime();
    known.current = new Set(jobs.map((job) => job.id));
  }, [jobs]);
}

function useRefreshDeliveries() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['rider-active'] }),
      client.invalidateQueries({ queryKey: ['rider-jobs'] }),
      client.invalidateQueries({ queryKey: ['rider-history'] }),
      client.invalidateQueries({ queryKey: ['rider-earnings'] }),
    ]);
}

function JobCard({ job }: { job: RiderJob }) {
  const money = useMoney();
  const toast = useToast();
  const refresh = useRefreshDeliveries();
  const now = useNow(30_000);
  const claim = useMutation({
    mutationFn: () => api.post(`/rider/orders/${job.id}/claim`),
    onSuccess: () => {
      toast.success('Order is yours. Head to the restaurant.');
      // The delivery now shows at the top of the page, above the list that was tapped.
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });
  return (
    <article className="job-card">
      <header>
        <div>
          <h3>{job.restaurantName}</h3>
          <p className="muted">{job.restaurantAddress}</p>
        </div>
        <div className="job-pay">
          <strong>{money(job.payout)}</strong>
          <span className="muted small">you earn</span>
        </div>
      </header>
      <dl className="job-facts">
        <div>
          <dt>Drop</dt>
          <dd>{job.dropArea}</dd>
        </div>
        {job.distanceKm !== null && (
          <div>
            <dt>To restaurant</dt>
            <dd>{formatDistance(job.distanceKm)}</dd>
          </div>
        )}
        <div>
          <dt>Order</dt>
          <dd>
            {plural(job.itemCount, 'item')}, {timeAgo(job.placedAt, now)}
          </dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>{job.paymentMethod === 'cod' ? `Collect ${money(job.total)} cash` : 'Paid online'}</dd>
        </div>
      </dl>
      <Button block onClick={() => claim.mutate()} loading={claim.isPending}>
        Take this order
      </Button>
    </article>
  );
}

function ActiveDelivery({ order }: { order: OrderDetail }) {
  const money = useMoney();
  const toast = useToast();
  const refresh = useRefreshDeliveries();
  const { settings } = useConfig();
  const [otp, setOtp] = useState('');
  const pickedUp = order.status === 'picked_up';
  const collectCash = order.paymentMethod === 'cod' && order.paymentStatus !== 'paid';

  const pickup = useMutation({
    mutationFn: () => api.post(`/rider/orders/${order.id}/pickup`),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });
  const deliver = useMutation({
    mutationFn: () => api.post(`/rider/orders/${order.id}/deliver`, { otp }),
    onSuccess: async () => {
      toast.success('Delivered. Nice work.');
      await refresh();
    },
  });
  const submitOtp = (e: FormEvent) => {
    e.preventDefault();
    deliver.mutate();
  };

  const { restaurant, address, customer } = order;

  return (
    <article className="delivery-card">
      <header>
        <h2>Order #{order.id}</h2>
        <OrderStatusBadge status={order.status} />
      </header>

      <Stop
        done={pickedUp}
        icon={<Store size={18} aria-hidden="true" />}
        title={`Pick up from ${restaurant.name}`}
        detail={`${restaurant.address}, ${restaurant.city}`}
        phone={restaurant.phone}
        directions={directionsUrl({ lat: restaurant.lat, lng: restaurant.lng, address: `${restaurant.name}, ${restaurant.address}, ${restaurant.city}` })}
      />
      <Stop
        icon={<MapPin size={18} aria-hidden="true" />}
        title={`Deliver to ${address.recipientName || customer.name}`}
        detail={addressText(address)}
        phone={address.phone || customer.phone}
        directions={directionsUrl({ lat: address.lat, lng: address.lng, address: addressText(address) })}
      />

      {order.instructions && <p className="ticket-note">{order.instructions}</p>}

      <details className="delivery-items">
        <summary>{plural(order.items.reduce((n, i) => n + i.quantity, 0), 'item')} to carry</summary>
        <ul className="ticket-items">
          {order.items.map((item, index) => (
            <li key={index}>
              <span className="qty">{item.quantity} ×</span>
              <span>
                <VegMark veg={item.isVeg} /> {item.name}
              </span>
            </li>
          ))}
        </ul>
      </details>

      <p className={`cash-line ${collectCash ? '' : 'paid'}`}>
        {collectCash ? (
          <>
            Collect cash <strong>{money(order.bill.total)}</strong>
          </>
        ) : (
          'Already paid. Nothing to collect.'
        )}
      </p>

      {pickedUp ? (
        <form className="otp-form" onSubmit={submitOtp} noValidate>
          <TextField
            label="Delivery code from the customer"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="4 digits"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          <FormError message={deliver.isError ? errorMessage(deliver.error) : null} />
          <Button type="submit" block size="lg" loading={deliver.isPending} disabled={otp.length !== 4}>
            Mark delivered
          </Button>
        </form>
      ) : (
        <div className="stack tight">
          {order.status === 'accepted' && <p className="muted">The restaurant has not started cooking yet.</p>}
          <Button block size="lg" onClick={() => pickup.mutate()} loading={pickup.isPending} disabled={order.status === 'accepted'}>
            I have picked up the food
          </Button>
        </div>
      )}

      <p className="support-line">
        <LifeBuoy size={16} aria-hidden="true" />
        {settings.supportPhone ? (
          <>
            Problem with this order? <a href={`tel:${settings.supportPhone}`}>Call support</a>
          </>
        ) : (
          'Problem with this order? Contact support.'
        )}
      </p>
    </article>
  );
}

function Stop({
  icon,
  title,
  detail,
  phone,
  directions,
  done = false,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  phone: string;
  directions: string;
  done?: boolean;
}) {
  return (
    <div className={`stop ${done ? 'done' : ''}`}>
      <span className="stop-icon">{icon}</span>
      <div className="stop-text">
        <strong>{title}</strong>
        <span>{detail}</span>
        {!done && (
          <div className="stop-actions">
            {phone && (
              <a className={buttonClass({ variant: 'secondary', size: 'sm' })} href={`tel:${phone}`}>
                <Phone size={15} aria-hidden="true" />
                <span>Call</span>
              </a>
            )}
            <a className={buttonClass({ variant: 'secondary', size: 'sm' })} href={directions} target="_blank" rel="noreferrer">
              <Navigation size={15} aria-hidden="true" />
              <span>Directions</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
