// Admin and owner logins. Only owners manage these.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ROLE_LABELS } from '../../../shared/constants.ts';
import type { User } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, Loadable } from '../../components/ui/Feedback.tsx';
import { SelectField } from '../../components/ui/Form.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { AddPersonDialog, ResetPasswordDialog } from '../shared/PersonDialogs.tsx';

export default function OwnerStaffPage() {
  const { settings } = useConfig();
  const { user: me } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  usePageTitle('Staff', settings.appName);
  const query = useQuery({ queryKey: ['owner-staff'], queryFn: () => api.get<{ staff: User[] }>('/owner/staff') });
  const [adding, setAdding] = useState(false);
  const [newRole, setNewRole] = useState<'admin' | 'owner'>('admin');
  const [resetting, setResetting] = useState<User | null>(null);
  const [disabling, setDisabling] = useState<User | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ['owner-staff'] });
  const enable = useMutation({
    mutationFn: (user: User) => api.patch(`/owner/staff/${user.id}/status`, { status: 'active' }),
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: refresh,
  });

  return (
    <div>
      <PageHeader
        title="Staff"
        subtitle="Admins run day-to-day work. Only owners see sales, payouts and settings."
        actions={
          <Button
            icon={<Plus size={16} />}
            onClick={() => {
              setNewRole('admin');
              setAdding(true);
            }}
          >
            Add staff
          </Button>
        }
      />
      <Loadable query={query}>
        {({ staff }) => (
          <ul className="manage-list panel">
            {staff.map((user) => (
              <li key={user.id}>
                <div className="manage-main">
                  <strong>
                    {user.name}
                    {user.id === me?.id ? ' (you)' : ''}
                  </strong>
                  <span className="muted">
                    {[user.email, user.phone].filter(Boolean).join(', ')}
                  </span>
                </div>
                <Badge tone={user.role === 'owner' ? 'blue' : 'grey'}>{ROLE_LABELS[user.role]}</Badge>
                {user.status === 'disabled' && <Badge tone="red">Disabled</Badge>}
                {user.id !== me?.id && (
                  <div className="row-actions">
                    {user.status === 'disabled' ? (
                      <Button size="sm" onClick={() => enable.mutate(user)}>
                        Enable
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => setDisabling(user)}>
                        Disable
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => setResetting(user)}>
                      Reset password
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Loadable>

      {adding && (
        <AddPersonDialog
          title="Add staff"
          onClose={() => setAdding(false)}
          extra={
            <SelectField
              label="Role"
              value={newRole}
              hint={newRole === 'owner' ? 'Owners see all sales and can change everything.' : 'Admins manage orders, restaurants and people. No sales figures.'}
              onChange={(e) => setNewRole(e.target.value as 'admin' | 'owner')}
            >
              <option value="admin">Admin</option>
              <option value="owner">Owner</option>
            </SelectField>
          }
          onSave={async ({ name, email, phone, password }) => {
            await api.post('/owner/staff', { role: newRole, name, email, phone, password });
            await refresh();
          }}
        />
      )}
      {resetting && <ResetPasswordDialog name={resetting.name} login={resetting.email} path={`/owner/staff/${resetting.id}/password`} onClose={() => setResetting(null)} />}
      {disabling && (
        <ConfirmDialog
          title={`Disable ${disabling.name}?`}
          message="They are logged out and cannot log in until enabled again."
          confirmLabel="Disable account"
          danger
          onClose={() => setDisabling(null)}
          onConfirm={async () => {
            await api.patch(`/owner/staff/${disabling.id}/status`, { status: 'disabled' });
            await refresh();
          }}
        />
      )}
    </div>
  );
}
