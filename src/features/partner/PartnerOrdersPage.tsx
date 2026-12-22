// Live order board for the kitchen.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, Phone } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { OrderStatus } from '../../../shared/constants.ts';
import type { OrderDetail, OrderListItem, Page } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { VegMark } from '../../components/food/VegMark.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable, OrderStatusBadge } from '../../components/ui/Feedback.tsx';
import { FormError, Switch, TextField } from '../../components/ui/Form.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { PageHeader, Pagination, Segmented } from '../../components/ui/Misc.tsx';
import { formatDateTime, minutesSince, timeAgo } from '../../lib/format.ts';
import { useNow, usePageTitle } from '../../lib/hooks.ts';
import { playChime, unlockSound } from '../../lib/sound.ts';
import { readStored, writeStored } from '../../lib/storage.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { PartnerPending } from './PendingNotice.tsx';
import { PARTNER_KEY, usePartnerRestaurant, type PartnerRestaurant } from './usePartnerRestaurant.ts';
import { orderTone } from '../../lib/orderTone.ts';
import { t } from '../../lib/i18n.ts';

type Board = Page<OrderListItem> & { details: OrderDetail[] };

// `tab` is the shorter name used by the tabs on small screens.
const COLUMNS: { key: 'new' | 'cooking' | 'ready'; title: string; tab: string; statuses: OrderStatus[] }[] = [
  { key: 'new', title: t('New'), tab: t('New'), statuses: ['placed'] },
  { key: 'cooking', title: t('In the kitchen'), tab: t('Cooking'), statuses: ['accepted', 'preparing'] },
  { key: 'ready', title: t('Ready and on the way'), tab: t('Ready'), statuses: ['ready', 'picked_up'] },
];

export default function PartnerOrdersPage() {
  const { user } = useAuth();
  const { settings } = useConfig();
  usePageTitle(t('Orders'), settings.appName);
  if (user?.status === 'pending') return <PartnerPending />;
  return <Orders />;
}

function Orders() {
  const [view, setView] = useState<'live' | 'past'>('live');
  const client = useQueryClient();
  const toast = useToast();
  const restaurant = usePartnerRestaurant();
  const open = useMutation({
    mutationFn: (isOpen: boolean) => api.patch<PartnerRestaurant>('/partner/restaurant/open', { isOpen }),
    onSuccess: (data) => {
      client.setQueryData(PARTNER_KEY, data);
      toast.success(data.restaurant.isOpen ? t('You are open for orders') : t('You are closed. No new orders will come in.'));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <div>
      <PageHeader
        title={t('Orders')}
        subtitle={restaurant.data?.restaurant.name}
        actions={
          restaurant.data && (
            <Switch
              label={restaurant.data.restaurant.isOpen ? t('Open for orders') : t('Closed')}
              checked={restaurant.data.restaurant.isOpen}
              disabled={open.isPending}
              onChange={(isOpen) => open.mutate(isOpen)}
            />
          )
        }
      />
      <div className="toolbar">
        <Segmented
          label={t('Orders shown')}
          value={view}
          onChange={setView}
          options={[
            { value: 'live', label: t('Live') },
            { value: 'past', label: t('Past') },
          ]}
        />
      </div>
      {view === 'live' ? <LiveBoard /> : <PastOrders />}
    </div>
  );
}

/** Chimes when a new order arrives. */
function useNewOrderAlert(orders: OrderDetail[] | undefined) {
  const toast = useToast();
  const known = useRef<Set<number> | null>(null);
  const [soundOn, setSoundOn] = useState(() => readStored('partner.sound', true));

  useEffect(() => {
    if (!orders) return;
    const placed = orders.filter((o) => o.status === 'placed').map((o) => o.id);
    if (known.current && placed.some((id) => !known.current!.has(id))) {
      if (soundOn) playChime();
      toast.info(t('New order received'));
    }
    known.current = new Set([...(known.current ?? []), ...placed]);
  }, [orders]);

  // Browsers allow sound only after the first tap on the page.
  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  function toggle() {
    const next = !soundOn;
    setSoundOn(next);
    writeStored('partner.sound', next);
    if (next) {
      unlockSound();
      setTimeout(playChime, 100);
    }
  }
  return { soundOn, toggle };
}

function LiveBoard() {
  const client = useQueryClient();
  const toast = useToast();
  // On phones one column shows at a time: the first one with orders, until the cook picks a tab.
  const [picked, setPicked] = useState<(typeof COLUMNS)[number]['key'] | null>(null);
  const [asking, setAsking] = useState<{ order: OrderDetail; status: 'rejected' | 'cancelled' } | null>(null);
  const now = useNow(30_000);
  const query = useQuery({
    queryKey: ['partner-orders', 'active'],
    queryFn: () => api.get<Board>('/partner/orders?scope=active'),
    refetchInterval: 8000,
    refetchIntervalInBackground: true, // keep chiming even when another tab is in front
  });
  const alerts = useNewOrderAlert(query.data?.details);

  const refresh = () => client.invalidateQueries({ queryKey: ['partner-orders'] });
  const change = useMutation({
    mutationFn: ({ id, status, reason }: { id: number; status: OrderStatus; reason?: string }) =>
      api.post(`/partner/orders/${id}/status`, { status, reason }),
    // On a phone only one column shows: follow the order to its new column.
    onSuccess: (_, { status }) => {
      const column = COLUMNS.find((c) => c.statuses.includes(status));
      if (column) setPicked(column.key);
    },
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });
  const busy = (id: number) => change.isPending && change.variables?.id === id;

  function actions(order: OrderDetail) {
    const set = (status: OrderStatus) => change.mutate({ id: order.id, status });
    switch (order.status) {
      case 'placed':
        return (
          <>
            <Button variant="ghost" size="sm" onClick={() => setAsking({ order, status: 'rejected' })}>
              {t('Reject')}
            </Button>
            <Button onClick={() => set('accepted')} loading={busy(order.id)}>
              {t('Accept order')}
            </Button>
          </>
        );
      case 'accepted':
      case 'preparing':
        return (
          <>
            <Button variant="ghost" size="sm" onClick={() => setAsking({ order, status: 'cancelled' })}>
              {t('Cancel')}
            </Button>
            {order.status === 'accepted' && (
              <Button variant="secondary" size="sm" onClick={() => set('preparing')} loading={busy(order.id)}>
                {t('Start cooking')}
              </Button>
            )}
            <Button onClick={() => set('ready')} loading={busy(order.id)}>
              {t('Food is ready')}
            </Button>
          </>
        );
      default:
        return null;
    }
  }

  return (
    <Loadable query={query}>
      {({ details }) => {
        const inColumn = (statuses: OrderStatus[]) => details.filter((o) => statuses.includes(o.status)).sort((a, b) => a.id - b.id);
        const tab = picked ?? COLUMNS.find((c) => inColumn(c.statuses).length)?.key ?? 'new';
        return (
          <>
            <div className="board-tools">
              <Segmented
                label={t('Order stage')}
                value={tab}
                onChange={setPicked}
                options={COLUMNS.map((c) => ({ value: c.key, label: c.tab, count: inColumn(c.statuses).length }))}
              />
              <Button variant="ghost" size="sm" icon={alerts.soundOn ? <Bell size={16} /> : <BellOff size={16} />} onClick={alerts.toggle}>
                {alerts.soundOn ? t('Sound on') : t('Sound off')}
              </Button>
            </div>
            <div className="board">
              {COLUMNS.map((column) => {
                const orders = inColumn(column.statuses);
                return (
                  <section key={column.key} className={`board-column ${column.key === tab ? 'current' : ''}`} aria-label={column.title}>
                    <h2>
                      {column.title} <span className="count">{orders.length}</span>
                    </h2>
                    {!orders.length && <p className="muted board-empty">{t('Nothing here.')}</p>}
                    {orders.map((order) => (
                      <Ticket key={order.id} order={order} now={now}>
                        {actions(order)}
                      </Ticket>
                    ))}
                  </section>
                );
              })}
            </div>
            {asking && (
              <ConfirmDialog
                title={asking.status === 'rejected' ? t('Reject order #{0}?', asking.order.id) : t('Cancel order #{0}?', asking.order.id)}
                message={t('The customer will see your reason.')}
                reasonLabel={t('Reason')}
                confirmLabel={asking.status === 'rejected' ? t('Reject order') : t('Cancel order')}
                danger
                onClose={() => setAsking(null)}
                onConfirm={async (reason) => {
                  await api.post(`/partner/orders/${asking.order.id}/status`, { status: asking.status, reason });
                  await refresh();
                }}
              />
            )}
          </>
        );
      }}
    </Loadable>
  );
}

function Ticket({ order, now, children }: { order: OrderDetail; now: number; children: ReactNode }) {
  const money = useMoney();
  const waiting = minutesSince(order.placedAt, now);
  return (
    <article
      className={`ticket-card tone-${orderTone(order.status, Boolean(order.rider))} ${order.status === 'placed' && waiting >= 5 ? 'urgent' : ''}`}
    >
      <header>
        <strong>#{order.id}</strong>
        <OrderStatusBadge status={order.status} hasRider={Boolean(order.rider)} />
        <span className="muted small">{timeAgo(order.placedAt, now)}</span>
      </header>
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
      <p className="ticket-meta">
        <span>{order.customer.name}</span>
        <strong>{money(order.bill.total)}</strong>
      </p>
      {order.rider ? (
        <p className="ticket-rider small">
          <span>
            {t('Rider:')} <strong>{order.rider.name}</strong>
            {order.rider.vehicleNumber ? `, ${order.rider.vehicleNumber}` : ''}
            <span className="block muted">{order.milestones.reachedRestaurantAt ? t('Rider is here') : t('Rider is on the way to you')}</span>
          </span>
          {order.rider.phone && (
            <a href={`tel:${order.rider.phone}`} aria-label={t('Call rider {0}', order.rider.name)}>
              <Phone size={14} aria-hidden="true" /> {t('Call')}
            </a>
          )}
        </p>
      ) : (
        order.status !== 'placed' && <p className="muted small">{t('Waiting for a rider to be assigned')}</p>
      )}
      {order.pickupCode && order.rider && order.status !== 'placed' && (
        <div className="pickup-code">
          <span>{t('Pickup code')}</span>
          <strong>{order.pickupCode}</strong>
          <p className="small">{t('Tell this code to the rider when you hand over the food. The rider types it to pick up.')}</p>
        </div>
      )}
      {order.rider && order.status !== 'placed' && order.status !== 'picked_up' && <HandoverWithRiderCode order={order} />}
      {children && <footer>{children}</footer>}
    </article>
  );
}

/** If the rider cannot type the pickup code, the restaurant types the rider's code instead. */
function HandoverWithRiderCode({ order }: { order: OrderDetail }) {
  const client = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const handover = useMutation({
    mutationFn: () => api.post(`/partner/orders/${order.id}/handover`, { code }),
    onSuccess: async () => {
      toast.success(t('Order #{0} handed over to the rider', order.id));
      await client.invalidateQueries({ queryKey: ['partner-orders'] });
    },
  });
  if (!open) {
    return (
      <button type="button" className="link-button small" onClick={() => setOpen(true)}>
        {t("Rider cannot type the code? Enter the rider's code")}
      </button>
    );
  }
  return (
    <form
      className="otp-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        handover.mutate();
      }}
    >
      <TextField
        label={t("Rider's code")}
        hint={t('Ask the rider for the 4-digit code in their app.')}
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
      />
      <FormError message={handover.isError ? errorMessage(handover.error) : null} />
      <Button type="submit" block disabled={code.length !== 4} loading={handover.isPending}>
        {t('Hand over the food')}
      </Button>
    </form>
  );
}

function PastOrders() {
  const money = useMoney();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['partner-orders', 'history', page],
    queryFn: () => api.get<Board>(`/partner/orders?scope=history&page=${page}`),
    placeholderData: keepPreviousData,
  });
  return (
    <Loadable query={query}>
      {({ items, total }) =>
        items.length ? (
          <div className="panel">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('Order')}</th>
                  <th>{t('Date')}</th>
                  <th>{t('Items')}</th>
                  <th>{t('Status')}</th>
                  <th className="num">{t('Food total')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((order) => (
                  <tr key={order.id}>
                    <td data-label="Order">#{order.id}</td>
                    <td data-label="Date" className="nowrap">
                      {formatDateTime(order.placedAt)}
                    </td>
                    <td data-label="Items">{order.itemsSummary}</td>
                    <td data-label="Status">
                      <OrderStatusBadge status={order.status} hasRider={Boolean(order.riderId)} />
                    </td>
                    <td data-label="Food total" className="num">
                      {money(order.total ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={page} pageSize={30} total={total} onChange={setPage} />
          </div>
        ) : (
          <EmptyState title={t('No past orders yet')} />
        )
      }
    </Loadable>
  );
}
