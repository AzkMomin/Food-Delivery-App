import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import type { ManagedRestaurant } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { buttonClass } from '../../components/ui/Button.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { MenuManager } from '../shared/MenuManager.tsx';

export default function AdminRestaurantMenuPage() {
  const id = Number(useParams().id) || 0;
  const { settings } = useConfig();
  usePageTitle('Restaurant menu', settings.appName);
  const query = useQuery({ queryKey: ['admin-restaurant', id], queryFn: () => api.get<{ restaurant: ManagedRestaurant }>(`/admin/restaurants/${id}`) });
  return (
    <div>
      <Link className={buttonClass({ variant: 'ghost', size: 'sm' })} to="/admin/restaurants">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Restaurants</span>
      </Link>
      <Loadable query={query}>
        {({ restaurant }) => (
          <>
            <PageHeader title={`${restaurant.name} menu`} />
            <MenuManager base={`/admin/restaurants/${id}`} pureVeg={restaurant.isPureVeg} />
          </>
        )}
      </Loadable>
    </div>
  );
}
