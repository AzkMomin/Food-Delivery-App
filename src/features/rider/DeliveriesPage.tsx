// The rider's home screen: go online, take orders, deliver them.
import { Capacitor } from '@capacitor/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, Coffee, LifeBuoy, MapPin, Navigation, Phone, Store } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { LIMITS, type RiderStatus } from '../../../shared/constants.ts';
import type { OrderDetail, RiderEarnings, RiderJob } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { VegMark } from '../../components/food/VegMark.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import type { MapLine, MapPoint } from '../../components/map/LiveMap.tsx';
import { AlertSwitch } from '../../components/ui/AlertSwitch.tsx';
import { EmptyState, Loadable, OrderStatusBadge, Skeleton } from '../../components/ui/Feedback.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { formatDistance, formatTime, plural, timeAgo } from '../../lib/format.ts';
import { distanceKm, routeUrl } from '../../lib/geo.ts';
import { useNow, usePageTitle } from '../../lib/hooks.ts';
import { playChime, unlockSound } from '../../lib/sound.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { useToast } from '../../state/toast.tsx';
import { addressText } from '../customer/AddressDialog.tsx';
import { useRiderContext } from './RiderLayout.tsx';
import { noticeOrders, toPings } from './riderAlerts.tsx';
import { type Position, useRiderProfile, useSetRiderStatus } from './useRider.ts';
import { orderTone } from '../../lib/orderTone.ts';
import { t } from '../../lib/i18n.ts';

const LiveMap = lazy(() => import('../../components/map/LiveMap.tsx'));

export default function DeliveriesPage() {
  const { pending } = useRiderContext();
  const { settings } = useConfig();
  usePageTitle(t('Deliveries'), settings.appName);
  return pending ? <>{pending}</> : <Deliveries />;
}

function Deliveries() {
  const { position } = useRiderContext();
  const { settings } = useConfig();
  const profile = useRiderProfile();
  const setStatus = useSetRiderStatus(position);
  const status = profile.data?.profile.status ?? 'offline';
  const online = status === 'online';
  const selfAssign = settings.riderSelfAssign;

  const active = useQuery({
    queryKey: ['rider-active'],
    queryFn: () => api.get<{ orders: OrderDetail[] }>('/rider/orders/active'),
    refetchInterval: 15_000, // sooner when a location update says something changed
    refetchIntervalInBackground: true,
  });
  const jobs = useQuery({
    queryKey: ['rider-jobs'],
    queryFn: () => api.get<{ jobs: RiderJob[] }>('/rider/orders/available'),
    refetchInterval: 10_000,
    refetchIntervalInBackground: true,
    enabled: online && selfAssign,
  });
  useNewJobAlert(online && selfAssign ? jobs.data?.jobs : undefined);
  const orders = active.data?.orders;
  useEffect(() => {
    if (orders) noticeOrders(toPings(orders));
  }, [orders]);
  const earnings = useQuery({ queryKey: ['rider-earnings'], queryFn: () => api.get<{ earnings: RiderEarnings }>('/rider/earnings') }).data?.earnings;
  const money = useMoney();
  const activeCount = active.data?.orders.length ?? 0;
  const busy = setStatus.isPending || !profile.data;

  return (
    <div className="stack">
      <AlertSwitch />
      <section className={`online-card ${status === 'online' ? 'on' : status === 'break' ? 'paused' : ''}`}>
        <div>
          <h1>{status === 'online' ? t('You are online') : status === 'break' ? t('You are on a break') : t('You are offline')}</h1>
          <StatusLine status={status} breakStartedAt={profile.data?.profile.breakStartedAt ?? null} />
        </div>
        <div className="online-actions">
          {status === 'offline' && (
            <Button size="lg" onClick={() => setStatus.mutate('online')} loading={busy && setStatus.variables === 'online'} disabled={busy}>
              {t('Go online')}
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
                {t('Take a break')}
              </Button>
              <Button variant="ghost" onClick={() => setStatus.mutate('offline')} disabled={busy || activeCount > 0}>
                {t('Go offline')}
              </Button>
            </>
          )}
          {status === 'break' && (
            <>
              <Button onClick={() => setStatus.mutate('online')} loading={busy && setStatus.variables === 'online'} disabled={busy}>
                {t('End break')}
              </Button>
              <Button variant="ghost" onClick={() => setStatus.mutate('offline')} disabled={busy}>
                {t('Go offline')}
              </Button>
            </>
          )}
        </div>
        {status === 'online' && activeCount > 0 && <p className="online-note">{t('Finish your current delivery to take a break or go offline.')}</p>}
      </section>

      {profile.data && !profile.data.profile.photoUrl && (
        <Link to="/rider/account" className="notice photo-nudge">
          {t('Add your photo, so customers know who is coming.')} <strong>{t('Add photo')}</strong>
        </Link>
      )}
      {earnings && (
        <Link to="/rider/earnings" className="today-line">
          <span>
            {t('Your earning today')} <strong>{money(earnings.today.earnings)}</strong>
          </span>
          <span>
            {t('Cash to hand over')} <strong>{money(earnings.cashInHand)}</strong>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      )}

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
        <EmptyState title={t('Enjoy your break')} text={t('New orders are paused. Tap End break when you are ready to deliver again.')} />
      )}

      {online && !selfAssign && activeCount === 0 && (
        <EmptyState
          title={t('Waiting for your next order')}
          text={t('When the admin assigns you an order, it appears here with a sound. Keep this page open and your location on.')}
        />
      )}

      {online && selfAssign && (
        <section className="stack">
          <h2>{t('Orders near you')}</h2>
          {activeCount >= LIMITS.maxActiveDeliveriesPerRider ? (
            <p className="notice">{t('Finish a delivery to take another one.')}</p>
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
                  <EmptyState title={t('No orders waiting')} text={t('New orders appear here by themselves. Stay online.')} />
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
    return <p>{t('Since {0}, {1}. New orders are paused.', formatTime(breakStartedAt), minutes < 1 ? t('just now') : plural(minutes, 'minute'))}</p>;
  }
  if (status !== 'online') return <p>{t('Go online to start getting orders.')}</p>;
  return (
    <p>
      {Capacitor.isNativePlatform()
        ? t('Location on, even with your phone locked. New orders show up here while the app is open.')
        : t('Location on. New orders show up here with a sound. Keep this page open.')}
    </p>
  );
}

/** A short chime when a new order shows up. */
function useNewJobAlert(jobs: RiderJob[] | undefined) {
  const known = useRef<Set<number> | null>(null);
  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener('pointerdown', unlock);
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
      toast.success(t('Order is yours. Head to the restaurant.'));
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
          <span className="muted small">{t('you earn')}</span>
        </div>
      </header>
      <dl className="job-facts">
        <div>
          <dt>{t('Drop')}</dt>
          <dd>{job.dropArea}</dd>
        </div>
        {job.distanceKm !== null && (
          <div>
            <dt>{t('To restaurant')}</dt>
            <dd>{formatDistance(job.distanceKm)}</dd>
          </div>
        )}
        <div>
          <dt>{t('Order')}</dt>
          <dd>
            {plural(job.itemCount, 'item')}, {timeAgo(job.placedAt, now)}
          </dd>
        </div>
        <div>
          <dt>{t('Payment')}</dt>
          <dd>{job.paymentMethod === 'cod' ? t('Collect {0} cash', money(job.total)) : t('Paid online')}</dd>
        </div>
      </dl>
      <Button block onClick={() => claim.mutate()} loading={claim.isPending}>
        {t('Take this order')}
      </Button>
    </article>
  );
}

function ActiveDelivery({ order }: { order: OrderDetail }) {
  const money = useMoney();
  const { settings } = useConfig();
  const { position } = useRiderContext();
  const pickedUp = order.status === 'picked_up';
  const collectCash = order.paymentMethod === 'cod' && order.paymentStatus !== 'paid';
  const { restaurant, address, customer } = order;
  const me = position();
  const target = pickedUp
    ? {
        lat: address.lat,
        lng: address.lng,
        name: address.recipientName || customer.name,
      }
    : { lat: restaurant.lat, lng: restaurant.lng, name: restaurant.name };
  const away = me && target.lat !== null && target.lng !== null ? distanceKm(me, { lat: target.lat, lng: target.lng }) : null;

  return (
    <article className={`delivery-card tone-${orderTone(order.status, true)}`}>
      <header>
        <h2>{t('Order #{0}', order.orderNo)}</h2>
        <OrderStatusBadge status={order.status} hasRider />
      </header>

      {order.riderCode && (
        <div className="rider-code">
          <span>{t('Your code for this order')}</span>
          <strong>{order.riderCode}</strong>
          <p className="small">{t('If a code does not work, the restaurant or the customer can type this code in their app instead.')}</p>
        </div>
      )}

      <ol className="delivery-steps">
        <li className={pickedUp ? 'done' : 'current'}>{pickedUp ? t('Picked up') : t('Go to the restaurant')}</li>
        <li className={pickedUp ? 'current' : ''}>{t('Deliver to the customer')}</li>
      </ol>

      <RouteMap order={order} me={me} />
      {away !== null && (
        <p className="route-line">
          <Navigation size={16} aria-hidden="true" /> {t('{0} is {1} away', target.name, formatDistance(Math.round(away * 10) / 10))}
        </p>
      )}

      {!pickedUp ? (
        <>
          <Stop
            icon={<Store size={18} aria-hidden="true" />}
            title={t('Pick up from {0}', restaurant.name)}
            detail={`${restaurant.address}, ${restaurant.city}`}
            phone={restaurant.phone}
            directions={routeUrl(
              {
                lat: restaurant.lat,
                lng: restaurant.lng,
                address: `${restaurant.name}, ${restaurant.address}, ${restaurant.city}`,
              },
              me,
            )}
          />
          <ReachedButton order={order} where="restaurant" />
          <KitchenHint order={order} />
          <HandoverForm
            order={order}
            path="pickup"
            question={t('Do you have the food?')}
            tap={t('I have picked up the food')}
            label={t('Pickup code from the restaurant')}
            hint={t('Ask the restaurant for the 4-digit pickup code on their order screen.')}
            submit={t('Confirm pickup')}
            done={t('Picked up. Now head to the customer.')}
          />
        </>
      ) : (
        <>
          <Stop
            icon={<MapPin size={18} aria-hidden="true" />}
            title={t('Deliver to {0}', address.recipientName || customer.name)}
            detail={addressText(address)}
            phone={address.phone || customer.phone}
            directions={routeUrl(
              {
                lat: address.lat,
                lng: address.lng,
                address: addressText(address),
              },
              me,
            )}
          />
          {order.instructions && <p className="ticket-note">{order.instructions}</p>}
          <ReachedButton order={order} where="customer" />
          <p className={`cash-line ${collectCash ? '' : 'paid'}`}>
            {collectCash ? (
              <>
                {t('Collect cash')} <strong>{money(order.bill.total)}</strong>
              </>
            ) : (
              t('Already paid. Nothing to collect.')
            )}
          </p>
          <HandoverForm
            order={order}
            path="deliver"
            question={
              collectCash ? t('Did you give the food and collect {0}?', money(order.bill.total)) : t('Did you give the food to the customer?')
            }
            tap={t('Mark delivered')}
            label={t('Delivery code from the customer')}
            hint={t('Ask the customer for the 4-digit code in their app, after they have the food.')}
            submit={t('Mark delivered')}
            done={t('Delivered. Nice work.')}
          />
        </>
      )}

      <details className="delivery-items">
        <summary>
          {t(
            '{0} to carry',
            plural(
              order.items.reduce((n, i) => n + i.quantity, 0),
              'item',
            ),
          )}
        </summary>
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

      <p className="support-line">
        <LifeBuoy size={16} aria-hidden="true" />
        {settings.supportPhone ? (
          <>
            {t('Problem with this order?')} <a href={`tel:${settings.supportPhone}`}>{t('Call support')}</a>
          </>
        ) : (
          t('Problem with this order? Contact the admin.')
        )}
      </p>
    </article>
  );
}

/** Where the rider is and where they are going: the restaurant first, then the customer. */
function RouteMap({ order, me }: { order: OrderDetail; me: Position | null }) {
  const points: MapPoint[] = [];
  const lines: MapLine[] = [];
  const { restaurant, address } = order;
  const shop = restaurant.lat !== null && restaurant.lng !== null ? { lat: restaurant.lat, lng: restaurant.lng } : null;
  const home = address.lat !== null && address.lng !== null ? { lat: address.lat, lng: address.lng } : null;
  if (me) points.push({ lat: me.lat, lng: me.lng, heading: me.heading, kind: 'me', label: t('You') });
  if (shop)
    points.push({
      ...shop,
      kind: 'restaurant',
      label: restaurant.name,
      tag: order.status === 'picked_up' ? undefined : t('Pickup'),
    });
  if (home)
    points.push({
      ...home,
      kind: 'home',
      label: t('Customer'),
      tag: order.status === 'picked_up' ? t('Drop') : undefined,
    });
  if (order.status !== 'picked_up') {
    if (me && shop) lines.push({ from: me, to: shop });
    if (shop && home) lines.push({ from: shop, to: home });
  } else if (me && home) {
    lines.push({ from: me, to: home });
  }
  if (points.length < 2) return null;
  return (
    <Suspense fallback={<Skeleton className="live-map" />}>
      <LiveMap points={points} lines={lines} label={t('Your route')} />
    </Suspense>
  );
}

function KitchenHint({ order }: { order: OrderDetail }) {
  if (order.status === 'accepted') return <p className="muted small">{t('The kitchen has accepted the order and will start cooking soon.')}</p>;
  if (order.status === 'preparing') return <p className="muted small">{t('The food is being cooked.')}</p>;
  if (order.status === 'ready') return <p className="notice small">{t('The food is ready for pickup.')}</p>;
  return null;
}

/** "I have reached": records the time when GPS has not noticed the arrival yet. */
function ReachedButton({ order, where }: { order: OrderDetail; where: 'restaurant' | 'customer' }) {
  const toast = useToast();
  const refresh = useRefreshDeliveries();
  const at = where === 'restaurant' ? order.milestones.reachedRestaurantAt : order.milestones.reachedCustomerAt;
  const reach = useMutation({
    mutationFn: () => api.post(`/rider/orders/${order.id}/reached`, { where }),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });
  if (at) {
    return (
      <p className="reached-line small">
        <CheckCircle2 size={16} aria-hidden="true" />{' '}
        {t('Reached {0} at {1}', where === 'restaurant' ? t('the restaurant') : t('the customer'), formatTime(at))}
      </p>
    );
  }
  return (
    <Button variant="secondary" block onClick={() => reach.mutate()} loading={reach.isPending}>
      {t('I have reached {0}', where === 'restaurant' ? t('the restaurant') : t('the customer'))}
    </Button>
  );
}

interface HandoverProps {
  order: OrderDetail;
  path: 'pickup' | 'deliver';
  label: string;
  hint: string;
  submit: string;
  done: string;
}

/** Orders paid online need the other side's code. Cash orders need one tap and a "yes". */
function HandoverForm({ question, tap, ...props }: HandoverProps & { question: string; tap: string }) {
  return props.order.needsCodes ? <CodeForm {...props} /> : <TapForm {...props} question={question} tap={tap} />;
}

function TapForm({ order, path, done, question, tap }: HandoverProps & { question: string; tap: string }) {
  const toast = useToast();
  const refresh = useRefreshDeliveries();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button block size="lg" onClick={() => setAsking(true)}>
        {tap}
      </Button>
      {asking && (
        <ConfirmDialog
          title={question}
          confirmLabel={t('Yes, done')}
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            await api.post(`/rider/orders/${order.id}/${path}`);
            toast.success(done);
            await refresh();
          }}
        />
      )}
    </>
  );
}

function CodeForm({ order, path, label, hint, submit, done }: HandoverProps) {
  const toast = useToast();
  const refresh = useRefreshDeliveries();
  const [code, setCode] = useState('');
  const send = useMutation({
    mutationFn: () => api.post(`/rider/orders/${order.id}/${path}`, { code }),
    onSuccess: async () => {
      toast.success(done);
      setCode('');
      await refresh();
    },
  });
  return (
    <form
      className="otp-form"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        send.mutate();
      }}
      noValidate
    >
      <TextField
        label={label}
        hint={hint}
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        placeholder={t('4 digits')}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
      />
      <FormError message={send.isError ? errorMessage(send.error) : null} />
      <Button type="submit" block size="lg" loading={send.isPending} disabled={code.length !== 4}>
        {submit}
      </Button>
    </form>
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
                <span>{t('Call')}</span>
              </a>
            )}
            <a className={buttonClass({ variant: 'secondary', size: 'sm' })} href={directions} target="_blank" rel="noreferrer">
              <Navigation size={15} aria-hidden="true" />
              <span>{t('Directions')}</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
