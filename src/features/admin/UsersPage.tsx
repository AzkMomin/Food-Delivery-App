// Riders and customers: approve, pause, add and reset passwords.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EyeOff, FileText, MapPin, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { RIDER_DOCUMENTS } from '../../../shared/constants.ts';
import type { AdminUser } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { PersonPhoto } from '../../components/ui/PersonPhoto.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { formatDate, plural } from '../../lib/format.ts';
import { useDebounced, usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { RiderFileDialog } from './RiderFileDialog.tsx';
import { CustomerDialog } from './CustomerDialog.tsx';
import { HideRestaurantsDialog } from './HideRestaurantsDialog.tsx';
import { AddPersonDialog, ResetPasswordDialog } from '../shared/PersonDialogs.tsx';

export default function AdminUsersPage({ role }: { role: 'rider' | 'customer' }) {
  const { settings } = useConfig();
  const client = useQueryClient();
  const toast = useToast();
  const title = role === 'rider' ? 'Riders' : 'Customers';
  usePageTitle(title, settings.appName);

  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<AdminUser | null>(null);
  const [filing, setFiling] = useState<{ id: number; name: string } | null>(null);
  const [viewing, setViewing] = useState<AdminUser | null>(null);
  const [hiding, setHiding] = useState<AdminUser | null>(null);
  const [disabling, setDisabling] = useState<AdminUser | null>(null);
  const query = useQuery({
    queryKey: ['admin-users', role, q],
    queryFn: () => api.get<{ users: AdminUser[] }>(`/admin/users?${new URLSearchParams({ role, q })}`),
  });
  const refresh = () =>
    Promise.all([client.invalidateQueries({ queryKey: ['admin-users'] }), client.invalidateQueries({ queryKey: ['admin-overview'] })]);
  const activate = useMutation({
    mutationFn: (user: AdminUser) => api.patch(`/admin/users/${user.id}/status`, { status: 'active' }),
    onSuccess: (_, user) => toast.success(`${user.name} can log in and ${role === 'rider' ? 'deliver' : 'order'}.`),
    onSettled: refresh,
  });

  return (
    <div>
      <PageHeader
        title={title}
        actions={
          <Button icon={<Plus size={16} />} onClick={() => setAdding(true)}>
            Add {role}
          </Button>
        }
      />
      <div className="toolbar">
        <label className="search-box">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">Search {title.toLowerCase()}</span>
          <input type="search" placeholder="Name, email or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>

      <Loadable query={query}>
        {({ users }) =>
          users.length ? (
            <ul className="manage-list panel">
              {users.map((user) => (
                <li key={user.id}>
                  {user.rider && <PersonPhoto src={user.rider.photoUrl} name={user.name} size={44} />}
                  <div className="manage-main">
                    {role === 'customer' ? (
                      <button type="button" className="link-button name-button" onClick={() => setViewing(user)}>
                        {user.name}
                      </button>
                    ) : user.status === 'active' ? (
                      <Link to={`/admin/riders/${user.id}`}>
                        <strong>{user.name}</strong>
                      </Link>
                    ) : (
                      <strong>{user.name}</strong>
                    )}
                    <span className="muted">{[user.phone, user.email].filter(Boolean).join(', ')}</span>
                    <span className="muted small">
                      {user.rider
                        ? `${user.rider.vehicleType} ${user.rider.vehicleNumber}. ${{ online: 'Online', break: 'On a break', offline: 'Offline' }[user.rider.status]}, ${user.rider.activeDeliveries} active`
                        : `Joined ${formatDate(user.createdAt)}${user.hiddenRestaurants ? `. ${plural(user.hiddenRestaurants, 'restaurant')} hidden` : ''}`}
                    </span>
                  </div>
                  <Badge tone={user.status === 'active' ? 'green' : user.status === 'pending' ? 'amber' : 'red'}>
                    {user.status === 'active' ? 'Active' : user.status === 'pending' ? 'Waiting for approval' : 'Disabled'}
                  </Badge>
                  <div className="row-actions">
                    {role === 'rider' && user.status === 'active' && (
                      <Link className={buttonClass({ variant: 'secondary', size: 'sm' })} to={`/admin/riders/${user.id}`}>
                        <MapPin size={15} aria-hidden="true" /> Live and activity
                      </Link>
                    )}
                    {user.status !== 'active' && (
                      <Button size="sm" onClick={() => activate.mutate(user)} loading={activate.isPending && activate.variables?.id === user.id}>
                        {user.status === 'pending' ? 'Approve' : 'Enable'}
                      </Button>
                    )}
                    {user.status !== 'disabled' && (
                      <Button size="sm" variant="ghost" onClick={() => setDisabling(user)}>
                        {user.status === 'pending' ? 'Reject' : 'Disable'}
                      </Button>
                    )}
                    {role === 'customer' && (
                      <Button size="sm" variant="secondary" onClick={() => setViewing(user)}>
                        Details
                      </Button>
                    )}
                    {role === 'customer' && (
                      <Button size="sm" variant="secondary" icon={<EyeOff size={15} />} onClick={() => setHiding(user)}>
                        Hide restaurants
                      </Button>
                    )}
                    {role === 'rider' && (
                      <Button size="sm" variant="secondary" icon={<FileText size={15} />} onClick={() => setFiling(user)}>
                        Documents {user.rider?.documents ?? 0}/{RIDER_DOCUMENTS.length}
                      </Button>
                    )}
                    {(user.hasPassword || role === 'rider') && (
                      <Button size="sm" variant="secondary" onClick={() => setResetting(user)}>
                        Reset password
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={q ? 'No one matches' : `No ${title.toLowerCase()} yet`} />
          )
        }
      </Loadable>

      {adding && (
        <AddPersonDialog
          title={`Add ${role}`}
          rider={role === 'rider'}
          phoneOnly
          onClose={() => setAdding(false)}
          onSave={async (values) => {
            const { id } = await api.post<{ id: number }>(
              '/admin/users',
              role === 'rider' ? { role, ...values } : { role, name: values.name, phone: values.phone },
            );
            await refresh();
            // Next: photos of the rider's papers.
            if (role === 'rider') setFiling({ id, name: values.name });
          }}
        />
      )}
      {filing && <RiderFileDialog id={filing.id} name={filing.name} onClose={() => setFiling(null)} />}
      {resetting && (
        <ResetPasswordDialog
          name={resetting.name}
          login={[resetting.phone, resetting.email].filter(Boolean).join(' or ')}
          path={`/admin/users/${resetting.id}/password`}
          onClose={() => setResetting(null)}
        />
      )}
      {viewing && <CustomerDialog id={viewing.id} name={viewing.name} onClose={() => setViewing(null)} />}
      {hiding && <HideRestaurantsDialog customer={hiding} onClose={() => setHiding(null)} onSaved={refresh} />}
      {disabling && (
        <ConfirmDialog
          title={`Disable ${disabling.name}?`}
          message={
            role === 'rider'
              ? 'They are signed out and waiting orders go back to the queue.'
              : 'They are signed out and cannot order until enabled again.'
          }
          confirmLabel="Disable account"
          danger
          onClose={() => setDisabling(null)}
          onConfirm={async () => {
            await api.patch(`/admin/users/${disabling.id}/status`, { status: 'disabled' });
            await refresh();
          }}
        />
      )}
    </div>
  );
}
