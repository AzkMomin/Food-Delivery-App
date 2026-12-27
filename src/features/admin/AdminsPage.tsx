// Admins can set a new password for another admin. Adding and disabling admins is for owners (Staff).
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { User } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { ResetPasswordDialog } from '../shared/PersonDialogs.tsx';

export default function AdminsPage() {
  const { settings } = useConfig();
  const { user: me } = useAuth();
  usePageTitle('Admins', settings.appName);
  const query = useQuery({ queryKey: ['admin-admins'], queryFn: () => api.get<{ admins: User[] }>('/admin/admins') });
  const [resetting, setResetting] = useState<User | null>(null);
  return (
    <div>
      <PageHeader title="Admins" subtitle="Only an owner can add or disable an admin." />
      <Loadable query={query}>
        {({ admins }) => (
          <ul className="manage-list panel">
            {admins.map((admin) => (
              <li key={admin.id}>
                <div className="manage-main">
                  <strong>
                    {admin.name}
                    {admin.id === me?.id ? ' (you)' : ''}
                  </strong>
                  <span className="muted">{[admin.email, admin.phone].filter(Boolean).join(', ')}</span>
                </div>
                {admin.status === 'disabled' && <Badge tone="red">Disabled</Badge>}
                {admin.id !== me?.id && (
                  <Button size="sm" variant="secondary" onClick={() => setResetting(admin)}>
                    Reset password
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Loadable>
      {resetting && (
        <ResetPasswordDialog
          name={resetting.name}
          login={resetting.email}
          path={`/admin/users/${resetting.id}/password`}
          onClose={() => setResetting(null)}
        />
      )}
    </div>
  );
}
