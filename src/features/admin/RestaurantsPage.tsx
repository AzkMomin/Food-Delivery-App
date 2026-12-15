import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { RestaurantStatus } from '../../../shared/constants.ts';
import type { ManagedRestaurant } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { FoodArt } from '../../components/food/FoodArt.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable, type Tone } from '../../components/ui/Feedback.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';

export const RESTAURANT_STATUS: Record<RestaurantStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Waiting for approval', tone: 'amber' },
  active: { label: 'Live', tone: 'green' },
  suspended: { label: 'Suspended', tone: 'red' },
};

export default function AdminRestaurantsPage() {
  const { settings } = useConfig();
  const client = useQueryClient();
  usePageTitle('Restaurants', settings.appName);
  const query = useQuery({ queryKey: ['admin-restaurants'], queryFn: () => api.get<{ restaurants: ManagedRestaurant[] }>('/admin/restaurants') });
  const [asking, setAsking] = useState<{ restaurant: ManagedRestaurant; status: RestaurantStatus } | null>(null);

  const action = (restaurant: ManagedRestaurant, status: RestaurantStatus, label: string) => (
    <Button size="sm" variant={status === 'suspended' ? 'ghost' : 'primary'} onClick={() => setAsking({ restaurant, status })}>
      {label}
    </Button>
  );

  return (
    <div>
      <PageHeader
        title="Restaurants"
        actions={
          <Link className={buttonClass()} to="/admin/restaurants/new">
            <Plus size={16} aria-hidden="true" />
            <span>Add restaurant</span>
          </Link>
        }
      />
      <Loadable query={query}>
        {({ restaurants }) =>
          restaurants.length ? (
            <ul className="manage-list panel">
              {restaurants.map((r) => (
                <li key={r.id}>
                  <FoodArt src={r.imageUrl} name={r.name} hints={r.cuisines} />
                  <div className="manage-main">
                    <Link to={`/admin/restaurants/${r.id}`}>
                      <strong>{r.name}</strong>
                    </Link>
                    <span className="muted">
                      {r.city}. {r.partner ? `Partner: ${r.partner.name}, ${r.partner.phone}` : 'No partner login'}
                    </span>
                  </div>
                  <Badge tone={RESTAURANT_STATUS[r.status].tone}>{RESTAURANT_STATUS[r.status].label}</Badge>
                  <div className="row-actions">
                    <Link className={buttonClass({ variant: 'secondary', size: 'sm' })} to={`/admin/restaurants/${r.id}/menu`}>
                      Menu
                    </Link>
                    {r.status === 'pending' && action(r, 'active', 'Approve')}
                    {r.status === 'active' && action(r, 'suspended', 'Suspend')}
                    {r.status === 'suspended' && action(r, 'active', 'Make live')}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No restaurants yet" text="Add one here, or ask restaurants to apply from the website." />
          )
        }
      </Loadable>

      {asking && (
        <ConfirmDialog
          title={asking.status === 'active' ? `Make ${asking.restaurant.name} live?` : `Suspend ${asking.restaurant.name}?`}
          message={
            asking.status !== 'active'
              ? 'Customers will no longer see it. Existing orders continue.'
              : asking.restaurant.fssaiNumber
                ? 'Customers will be able to see it and order.'
                : 'Customers will be able to see it and order. It has no FSSAI licence number yet, which Indian rules require before listing.'
          }
          confirmLabel={asking.status === 'active' ? 'Make live' : 'Suspend'}
          danger={asking.status === 'suspended'}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            await api.patch(`/admin/restaurants/${asking.restaurant.id}/status`, { status: asking.status });
            await Promise.all([client.invalidateQueries({ queryKey: ['admin-restaurants'] }), client.invalidateQueries({ queryKey: ['admin-overview'] })]);
          }}
        />
      )}
    </div>
  );
}
