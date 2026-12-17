// Choose the rider for an order: available riders, nearest to the restaurant first,
// with a search by name. Used on the order page and in the orders list.
import { useMutation, useQuery } from '@tanstack/react-query';
import { Phone, Search } from 'lucide-react';
import { useState } from 'react';
import { LIMITS } from '../../../shared/constants.ts';
import type { RiderChoice } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, Switch, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { formatDistance, freshness, plural } from '../../lib/format.ts';
import { useToast } from '../../state/toast.tsx';

const STATUS_TEXT = {
  online: 'Online',
  break: 'On a break',
  offline: 'Offline',
} as const;

export function AssignRiderDialog({
  orderId,
  currentRiderId,
  onClose,
  onDone,
}: {
  orderId: number;
  currentRiderId: number | null;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const changing = currentRiderId !== null;
  const riders = useQuery({
    queryKey: ['admin-order-riders', orderId],
    queryFn: () => api.get<{ riders: RiderChoice[] }>(`/admin/orders/${orderId}/riders`),
    refetchInterval: 10_000,
  });
  const assign = useMutation({
    mutationFn: (riderId: number) => api.post(`/admin/orders/${orderId}/assign`, { riderId, reason }),
    onSuccess: async () => {
      toast.success(changing ? 'Rider changed' : 'Rider assigned');
      await onDone();
      onClose();
    },
  });

  return (
    <Modal title={changing ? `Change the rider of order #${orderId}` : `Assign a rider to order #${orderId}`} onClose={onClose} size="lg">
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
        <div className="rider-filter">
          <label className="search-box">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Find a rider by name</span>
            <input type="search" autoFocus placeholder="Type a rider's name" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <Switch label="Show riders who are offline or on a break" checked={showAll} onChange={setShowAll} />
        </div>
        <FormError message={assign.isError ? errorMessage(assign.error) : null} />
        <Loadable query={riders}>
          {({ riders: all }) => {
            if (!all.length) return <EmptyState title="No riders yet" text="Riders appear here once they sign up and you approve them under Riders." />;
            const words = search.trim().toLowerCase();
            const list = all.filter(
              (r) => (showAll || r.status === 'online' || r.id === currentRiderId) && (!words || r.name.toLowerCase().includes(words) || (r.phone ?? '').includes(words)),
            );
            const available = all.filter((r) => r.status === 'online').length;
            return (
              <>
                <p className="muted small">
                  {available ? `${plural(available, 'rider')} available now, nearest to the restaurant first.` : 'No rider is online right now.'}
                </p>
                {list.length ? (
                  <ul className="rider-choices">
                    {list.map((rider) => (
                      <RiderRow
                        key={rider.id}
                        rider={rider}
                        current={rider.id === currentRiderId}
                        busy={assign.isPending && assign.variables === rider.id}
                        onAssign={() => assign.mutate(rider.id)}
                      />
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    title={words ? `No rider called "${search.trim()}"` : 'No rider is available'}
                    text={showAll ? 'Try another name.' : 'Turn on "Show riders who are offline or on a break" to see everyone.'}
                  />
                )}
              </>
            );
          }}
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
