// All restaurants: search as you type, and switch each one active or inactive, on or off.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { RestaurantStatus } from '../../../shared/constants.ts';
import type { ManagedRestaurant } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { FoodArt } from '../../components/food/FoodArt.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable, type Tone } from '../../components/ui/Feedback.tsx';
import { Switch } from '../../components/ui/Form.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { plural } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { ResetPasswordDialog } from '../shared/PersonDialogs.tsx';
import { useConfig } from '../../state/config.tsx';

export const RESTAURANT_STATUS: Record<RestaurantStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Waiting for approval', tone: 'amber' },
  active: { label: 'Active', tone: 'green' },
  suspended: { label: 'Inactive', tone: 'red' },
};

type Change = 'approve' | 'activate' | 'deactivate' | 'on' | 'off';

/** The question before each change. Nothing happens until it is confirmed. */
function question(change: Change, r: ManagedRestaurant): { title: string; message: string; confirm: string; danger?: boolean } {
  const licence = r.fssaiNumber ? '' : ' It has no FSSAI licence number yet, which Indian rules require before listing.';
  switch (change) {
    case 'approve':
      return { title: `Approve ${r.name}?`, message: `Customers will be able to see it and order.${licence}`, confirm: 'Approve' };
    case 'activate':
      return { title: `Make ${r.name} active?`, message: `Customers will see it in the app again.${licence}`, confirm: 'Make active' };
    case 'deactivate':
      return {
        title: `Make ${r.name} inactive?`,
        message: 'Customers will not see it at all. Orders already placed continue.',
        confirm: 'Make inactive',
        danger: true,
      };
    case 'on':
      return { title: `Turn on ${r.name}?`, message: 'Customers can order from it now.', confirm: 'Turn on' };
    case 'off':
      return {
        title: `Turn off ${r.name}?`,
        message: 'Customers see it as closed and cannot order. Orders already placed continue. The restaurant can turn itself on again.',
        confirm: 'Turn off',
        danger: true,
      };
  }
}

const matches = (r: ManagedRestaurant, words: string[]) => {
  const text = [r.name, r.city, r.address, r.phone, r.partner?.name, r.partner?.phone, ...r.cuisines].join(' ').toLowerCase();
  return words.every((word) => text.includes(word));
};

export default function AdminRestaurantsPage() {
  const { settings } = useConfig();
  const client = useQueryClient();
  usePageTitle('Restaurants', settings.appName);
  const query = useQuery({ queryKey: ['admin-restaurants'], queryFn: () => api.get<{ restaurants: ManagedRestaurant[] }>('/admin/restaurants') });
  const [search, setSearch] = useState('');
  const [asking, setAsking] = useState<{ restaurant: ManagedRestaurant; change: Change } | null>(null);
  const [resetting, setResetting] = useState<ManagedRestaurant['partner']>(null);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);

  async function apply({ restaurant, change }: NonNullable<typeof asking>) {
    const path = `/admin/restaurants/${restaurant.id}`;
    if (change === 'on' || change === 'off') await api.patch(`${path}/open`, { isOpen: change === 'on' });
    else await api.patch(`${path}/status`, { status: change === 'deactivate' ? 'suspended' : 'active' });
    await Promise.all(['admin-restaurants', 'admin-overview'].map((key) => client.invalidateQueries({ queryKey: [key] })));
  }
  const ask = asking && question(asking.change, asking.restaurant);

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
      <div className="toolbar">
        <label className="search-box">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">Search restaurants</span>
          <input type="search" placeholder="Name, area, phone or food" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>
      <Loadable query={query}>
        {({ restaurants }) => {
          const shown = restaurants.filter((r) => matches(r, words));
          if (!restaurants.length)
            return <EmptyState title="No restaurants yet" text="Add one here, or ask restaurants to apply from the website." />;
          if (!shown.length) return <EmptyState title="No restaurant matches" text={`Nothing found for "${search.trim()}".`} />;
          return (
            <>
              {words.length > 0 && <p className="muted small">{plural(shown.length, 'restaurant')} found</p>}
              <ul className="manage-list panel">
                {shown.map((r) => (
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
                    {r.status === 'pending' ? (
                      <>
                        <Badge tone={RESTAURANT_STATUS.pending.tone}>{RESTAURANT_STATUS.pending.label}</Badge>
                        <Button size="sm" onClick={() => setAsking({ restaurant: r, change: 'approve' })}>
                          Approve
                        </Button>
                      </>
                    ) : (
                      <div className="inline-switches">
                        <Switch
                          label={r.status === 'active' ? 'Active' : 'Inactive'}
                          checked={r.status === 'active'}
                          onChange={(on) => setAsking({ restaurant: r, change: on ? 'activate' : 'deactivate' })}
                        />
                        <Switch
                          label={r.isOpen ? 'On' : 'Off'}
                          checked={r.isOpen}
                          disabled={r.status !== 'active'}
                          onChange={(on) => setAsking({ restaurant: r, change: on ? 'on' : 'off' })}
                        />
                      </div>
                    )}
                    {r.partner && (
                      <Button size="sm" variant="secondary" onClick={() => setResetting(r.partner)}>
                        Reset password
                      </Button>
                    )}
                    <Link className={buttonClass({ variant: 'secondary', size: 'sm' })} to={`/admin/restaurants/${r.id}/menu`}>
                      Menu
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Loadable>

      {resetting && (
        <ResetPasswordDialog
          name={resetting.name}
          login={[resetting.phone, resetting.email].filter(Boolean).join(' or ')}
          path={`/admin/users/${resetting.id}/password`}
          onClose={() => setResetting(null)}
        />
      )}
      {asking && ask && (
        <ConfirmDialog
          title={ask.title}
          message={ask.message}
          confirmLabel={ask.confirm}
          danger={ask.danger}
          onClose={() => setAsking(null)}
          onConfirm={() => apply(asking)}
        />
      )}
    </div>
  );
}
