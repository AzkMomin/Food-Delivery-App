// Choose which restaurants one customer does not see. Ticked = hidden.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import type { AdminUser, ManagedRestaurant } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { FormError } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { plural } from '../../lib/format.ts';
import { useToast } from '../../state/toast.tsx';

export function HideRestaurantsDialog({ customer, onClose, onSaved }: { customer: AdminUser; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const client = useQueryClient();
  const toast = useToast();
  const path = `/admin/users/${customer.id}/hidden-restaurants`;
  const query = useQuery({
    queryKey: ['admin-hidden-restaurants', customer.id],
    queryFn: async () => {
      const [{ restaurants }, { restaurantIds }] = await Promise.all([
        api.get<{ restaurants: ManagedRestaurant[] }>('/admin/restaurants'),
        api.get<{ restaurantIds: number[] }>(path),
      ]);
      return { restaurants, restaurantIds };
    },
    // Always start from what is saved now, and do not change the ticks while the admin is choosing.
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const [search, setSearch] = useState('');
  const hidden = picked ?? new Set(query.data?.restaurantIds);

  const save = useMutation({
    mutationFn: () => api.put(path, { restaurantIds: [...hidden] }),
    onSuccess: async () => {
      toast.success(hidden.size ? `${plural(hidden.size, 'restaurant')} hidden from ${customer.name}` : `${customer.name} can see every restaurant`);
      await Promise.all([onSaved(), client.invalidateQueries({ queryKey: ['admin-hidden-restaurants', customer.id] })]);
      onClose();
    },
  });

  const change = (ids: number[], hide: boolean) => {
    const next = new Set(hidden);
    for (const id of ids) {
      if (hide) next.add(id);
      else next.delete(id);
    }
    setPicked(next);
  };

  return (
    <Modal
      title={`Hide restaurants from ${customer.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!picked}>
            Save
          </Button>
        </>
      }
    >
      <div className="stack">
        <p className="muted small">
          Tick the restaurants to hide. {customer.name} will not see them or be able to order from them after logging in. Orders already placed are not
          affected.
        </p>
        <FormError message={save.isError ? errorMessage(save.error) : null} />
        <Loadable query={query}>
          {({ restaurants }) => {
            if (!restaurants.length) return <EmptyState title="No restaurants yet" />;
            const words = search.trim().toLowerCase();
            const shown = restaurants.filter((r) => !words || r.name.toLowerCase().includes(words));
            const ids = shown.map((r) => r.id);
            const allHidden = ids.length > 0 && ids.every((id) => hidden.has(id));
            return (
              <>
                <label className="search-box">
                  <Search size={18} aria-hidden="true" />
                  <span className="sr-only">Find a restaurant</span>
                  <input type="search" placeholder="Restaurant name" value={search} onChange={(e) => setSearch(e.target.value)} />
                </label>
                <div className="pick-bar">
                  <span className="small" aria-live="polite">
                    {hidden.size ? `${hidden.size} hidden` : 'None hidden'}
                  </span>
                  {ids.length > 0 && (
                    <button type="button" className="link-button small" onClick={() => change(ids, !allHidden)}>
                      {allHidden ? 'Untick all' : 'Tick all'}
                      {words ? ' shown' : ''}
                    </button>
                  )}
                </div>
                {shown.length ? (
                  <ul className="pick-list">
                    {shown.map((r) => (
                      <li key={r.id}>
                        <label>
                          <input type="checkbox" checked={hidden.has(r.id)} onChange={(e) => change([r.id], e.target.checked)} />
                          <span>
                            <strong>{r.name}</strong>
                            <span className="muted small block">{r.address}</span>
                          </span>
                          {r.status !== 'active' && <Badge>Not live</Badge>}
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No restaurant matches" />
                )}
              </>
            );
          }}
        </Loadable>
      </div>
    </Modal>
  );
}
