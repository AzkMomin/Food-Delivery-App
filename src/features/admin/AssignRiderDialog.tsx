// Choose the rider for an order: every rider, one per line, the nearest who is online first, with
// their orders, phone and location. Used on the dashboard, the order page and the orders list.
import { useMutation, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import type { RiderChoice } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { plural } from '../../lib/format.ts';
import { useToast } from '../../state/toast.tsx';
import { RIDER_STATUS, RiderFacts } from './RiderFacts.tsx';

export function AssignRiderDialog({
  orderId,
  orderNo,
  currentRiderId,
  onClose,
  onDone,
}: {
  orderId: number;
  orderNo: string;
  currentRiderId: number | null;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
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
    <Modal title={changing ? `Change the rider of order #${orderNo}` : `Assign a rider to order #${orderNo}`} onClose={onClose} size="lg">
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
        </div>
        <FormError message={assign.isError ? errorMessage(assign.error) : null} />
        <Loadable query={riders}>
          {({ riders: all }) => {
            if (!all.length)
              return <EmptyState title="No riders yet" text="Riders appear here once they sign up and you approve them under Riders." />;
            const words = search.trim().toLowerCase();
            const list = all.filter((r) => !words || r.name.toLowerCase().includes(words) || (r.phone ?? '').includes(words));
            const available = all.filter((r) => r.status === 'online').length;
            return (
              <>
                <p className="muted small">
                  {available
                    ? `${plural(available, 'rider')} online of ${all.length}. The nearest to the restaurant comes first.`
                    : 'No rider is online right now, so nobody can be assigned.'}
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
                  <EmptyState title={`No rider called "${search.trim()}"`} text="Try another name or phone number." />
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
  const blocked = rider.status !== 'online';
  return (
    <li className={`rider-choice ${blocked ? 'blocked' : ''}`}>
      <RiderFacts rider={rider} fromRestaurant={rider.distanceKm} current={current} />
      <Button size="sm" disabled={blocked || current} loading={busy} onClick={onAssign}>
        {current ? 'Assigned' : blocked ? RIDER_STATUS[rider.status] : 'Assign'}
      </Button>
    </li>
  );
}
