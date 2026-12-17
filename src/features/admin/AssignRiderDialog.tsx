// Choose the rider for an order: online riders first, nearest to the restaurant first.
import { useMutation, useQuery } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import { useState } from 'react';
import { LIMITS } from '../../../shared/constants.ts';
import type { OrderDetail, RiderChoice } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { formatDistance, freshness, plural } from '../../lib/format.ts';
import { useToast } from '../../state/toast.tsx';

const STATUS_TEXT = {
  online: 'Online',
  break: 'On a break',
  offline: 'Offline',
} as const;

export function AssignRiderDialog({ order, onClose, onDone }: { order: OrderDetail; onClose: () => void; onDone: () => Promise<unknown> }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const changing = Boolean(order.rider);
  const riders = useQuery({
    queryKey: ['admin-order-riders', order.id],
    queryFn: () => api.get<{ riders: RiderChoice[] }>(`/admin/orders/${order.id}/riders`),
    refetchInterval: 10_000,
  });
  const assign = useMutation({
    mutationFn: (riderId: number) => api.post(`/admin/orders/${order.id}/assign`, { riderId, reason }),
    onSuccess: async () => {
      toast.success(changing ? 'Rider changed' : 'Rider assigned');
      await onDone();
      onClose();
    },
  });

  return (
    <Modal title={changing ? `Change the rider of order #${order.id}` : `Assign a rider to order #${order.id}`} onClose={onClose} size="lg">
      <div className="stack">
        {changing && (
          <TextField
            label="Why change the rider?"
            optional
            placeholder="Rider's bike broke down"
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint="Saved in the order history. The new rider gets a new code."
          />
        )}
        <FormError message={assign.isError ? errorMessage(assign.error) : null} />
        <Loadable query={riders}>
          {({ riders: list }) =>
            list.length ? (
              <ul className="rider-choices">
                {list.map((rider) => (
                  <RiderRow
                    key={rider.id}
                    rider={rider}
                    current={rider.id === order.rider?.id}
                    busy={assign.isPending && assign.variables === rider.id}
                    onAssign={() => assign.mutate(rider.id)}
                  />
                ))}
              </ul>
            ) : (
              <EmptyState title="No riders yet" text="Riders appear here once they sign up and you approve them under Riders." />
            )
          }
        </Loadable>
      </div>
    </Modal>
  );
}

function RiderRow({ rider, current, busy, onAssign }: { rider: RiderChoice; current: boolean; busy: boolean; onAssign: () => void }) {
  const stale = !rider.locationUpdatedAt || Date.now() - Date.parse(rider.locationUpdatedAt) > LIMITS.riderLocationMaxAgeSeconds * 1000;
  const blocked = rider.status !== 'online';
  return (
    <li className={`rider-choice ${blocked ? 'blocked' : ''}`}>
      <div className="rider-choice-main">
        <strong>
          {rider.name} {current && <Badge>Current rider</Badge>}
        </strong>
        <span className="small">
          <span className={`dot status-${rider.status}`} aria-hidden="true" /> {STATUS_TEXT[rider.status]}
          {rider.activeOrders > 0 ? `, carrying ${plural(rider.activeOrders, 'order')}` : rider.status === 'online' ? ', free' : ''}
        </span>
        <span className="muted small">
          {rider.distanceKm !== null ? `${formatDistance(rider.distanceKm)} from the restaurant` : 'Location not known'}
          {rider.locationUpdatedAt ? `, updated ${freshness(rider.locationUpdatedAt)}` : ''}
          {rider.status === 'online' && stale ? ' (old location)' : ''}
        </span>
        {rider.phone && (
          <a className="small call-link" href={`tel:${rider.phone}`}>
            <Phone size={13} aria-hidden="true" /> {rider.phone}
          </a>
        )}
      </div>
      <Button size="sm" disabled={blocked || current} loading={busy} onClick={onAssign}>
        {current ? 'Assigned' : blocked ? STATUS_TEXT[rider.status] : 'Assign'}
      </Button>
    </li>
  );
}
