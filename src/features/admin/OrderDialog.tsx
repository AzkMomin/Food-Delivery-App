// One order, with the actions an admin can take on it.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { isActiveStatus, ORDER_STATUSES, ORDER_TRANSITIONS, STATUS_LABELS, type OrderStatus } from '../../../shared/constants.ts';
import type { AdminUser, OrderDetail } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { BillSummary } from '../../components/food/BillSummary.tsx';
import { VegMark } from '../../components/food/VegMark.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable, OrderStatusBadge } from '../../components/ui/Feedback.tsx';
import { SelectField } from '../../components/ui/Form.tsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.tsx';
import { formatDateTime, formatTime } from '../../lib/format.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';
import { addressText } from '../customer/AddressDialog.tsx';

const ACTION_LABELS: Partial<Record<OrderStatus, string>> = {
  accepted: 'Accept for restaurant',
  preparing: 'Mark as cooking',
  ready: 'Mark ready',
  picked_up: 'Mark picked up',
  delivered: 'Mark delivered',
  cancelled: 'Cancel order',
  rejected: 'Reject order',
};

export function OrderDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['admin-order', id],
    queryFn: () => api.get<{ order: OrderDetail }>(`/admin/orders/${id}`),
    refetchInterval: 8000,
  });
  return (
    <Modal title={`Order #${id}`} onClose={onClose} size="lg">
      <Loadable query={query}>{({ order }) => <Details order={order} />}</Loadable>
    </Modal>
  );
}

function Details({ order }: { order: OrderDetail }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState<'cancelled' | 'rejected' | 'delivered' | null>(null);
  const active = isActiveStatus(order.status);
  const next = ORDER_STATUSES.filter((s) => ORDER_TRANSITIONS[order.status][s]?.includes(user!.role));

  const refresh = async () => {
    await Promise.all(['admin-order', 'admin-orders', 'admin-overview'].map((key) => client.invalidateQueries({ queryKey: [key] })));
  };
  const setStatus = useMutation({
    mutationFn: (status: OrderStatus) => api.post(`/admin/orders/${order.id}/status`, { status }),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });

  return (
    <div className="stack">
      <p className="row-actions">
        <OrderStatusBadge status={order.status} />
        <span className="muted">
          Placed {formatDateTime(order.placedAt)}, {order.paymentMethod === 'cod' ? 'cash on delivery' : order.paymentMethod}
          {order.paymentStatus === 'paid' ? ', paid' : ''}
        </span>
      </p>
      {order.cancelReason && <p className="notice notice-red">Reason: {order.cancelReason}</p>}

      <div className="detail-grid">
        <section>
          <h3>Restaurant</h3>
          <p>
            <strong>{order.restaurant.name}</strong>
            <br />
            {order.restaurant.address}, {order.restaurant.city}
            <br />
            <a href={`tel:${order.restaurant.phone}`}>{order.restaurant.phone}</a>
          </p>
        </section>
        <section>
          <h3>Customer</h3>
          <p>
            <strong>{order.customer.name}</strong>
            <br />
            {addressText(order.address)}
            <br />
            <a href={`tel:${order.address.phone || order.customer.phone}`}>{order.address.phone || order.customer.phone}</a>
          </p>
        </section>
        <section>
          <h3>Rider</h3>
          {active ? (
            <AssignRider order={order} onDone={refresh} />
          ) : order.rider ? (
            <p>
              <strong>{order.rider.name}</strong>
              <br />
              <a href={`tel:${order.rider.phone}`}>{order.rider.phone}</a>
            </p>
          ) : (
            <p className="muted">No rider</p>
          )}
        </section>
      </div>

      <section>
        <h3>Items</h3>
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

      <section>
        <h3>Timeline</h3>
        <ul className="timeline">
          {order.events.map((event, index) => (
            <li key={index}>
              <span className="muted">{formatTime(event.at)}</span>
              <span>{event.note || STATUS_LABELS[event.status]}</span>
            </li>
          ))}
        </ul>
      </section>

      {next.length > 0 && (
        <div className="row-actions end">
          {next.map((status) =>
            status === 'cancelled' || status === 'rejected' ? (
              <Button key={status} variant="ghost" onClick={() => setAsking(status)}>
                {ACTION_LABELS[status]}
              </Button>
            ) : (
              <Button
                key={status}
                variant={status === 'delivered' ? 'secondary' : 'primary'}
                loading={setStatus.isPending && setStatus.variables === status}
                onClick={() => (status === 'delivered' ? setAsking('delivered') : setStatus.mutate(status))}
              >
                {ACTION_LABELS[status] ?? STATUS_LABELS[status]}
              </Button>
            ),
          )}
        </div>
      )}

      {asking && (
        <ConfirmDialog
          title={asking === 'delivered' ? `Mark order #${order.id} delivered?` : `Cancel order #${order.id}?`}
          message={
            asking === 'delivered'
              ? 'Use this only if the customer has the food and the rider could not enter their code.'
              : 'The customer will see your reason.'
          }
          reasonLabel={asking === 'delivered' ? undefined : 'Reason'}
          confirmLabel={ACTION_LABELS[asking]!}
          danger={asking !== 'delivered'}
          onClose={() => setAsking(null)}
          onConfirm={async (reason) => {
            await api.post(`/admin/orders/${order.id}/status`, { status: asking, reason });
            await refresh();
          }}
        />
      )}
    </div>
  );
}

function AssignRider({ order, onDone }: { order: OrderDetail; onDone: () => Promise<unknown> }) {
  const toast = useToast();
  const riders = useQuery({ queryKey: ['admin-users', 'rider', ''], queryFn: () => api.get<{ users: AdminUser[] }>('/admin/users?role=rider') });
  const assign = useMutation({
    mutationFn: (riderId: number | null) => api.post(`/admin/orders/${order.id}/assign`, { riderId }),
    onSuccess: () => toast.success('Rider updated'),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: onDone,
  });
  // Riders who are online come first, least busy at the top; riders on a break cannot be chosen.
  const rank = (u: AdminUser) => ({ online: 0, break: 1, offline: 2 })[u.rider?.status ?? 'offline'];
  const choices = (riders.data?.users.filter((u) => u.status === 'active') ?? []).sort(
    (a, b) => rank(a) - rank(b) || (a.rider?.activeDeliveries ?? 0) - (b.rider?.activeDeliveries ?? 0),
  );
  const workload = (u: AdminUser) =>
    u.rider?.status === 'break' ? 'on a break' : u.rider?.status !== 'online' ? 'offline' : u.rider.activeDeliveries ? `${u.rider.activeDeliveries} active` : 'free';

  return (
    <>
      <SelectField
        label="Assigned rider"
        value={order.rider?.id ?? ''}
        disabled={assign.isPending || !riders.data}
        onChange={(e) => assign.mutate(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="" disabled={order.status === 'picked_up'}>
          Not assigned
        </option>
        {order.rider && !choices.some((r) => r.id === order.rider!.id) && <option value={order.rider.id}>{order.rider.name}</option>}
        {choices.map((r) => (
          <option key={r.id} value={r.id} disabled={r.rider?.status === 'break' && r.id !== order.rider?.id}>
            {r.name}, {workload(r)}
          </option>
        ))}
      </SelectField>
      {order.rider?.phone && (
        <p>
          <a href={`tel:${order.rider.phone}`}>{order.rider.phone}</a>
        </p>
      )}
    </>
  );
}
