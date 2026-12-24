import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Address } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { AccountSettings } from '../shared/AccountSettings.tsx';
import { addressText, AddressDialog } from './AddressDialog.tsx';
import { InviteFriends } from './InviteFriends.tsx';
import { FoodPreferences } from './FoodPreferences.tsx';
import { t } from '../../lib/i18n.ts';

export default function AccountPage() {
  const { settings } = useConfig();
  usePageTitle(t('My account'), settings.appName);
  return (
    <div className="account-page">
      <PageHeader title={t('My account')} />
      <InviteFriends />
      <FoodPreferences />
      <Addresses />
      <AccountSettings />
    </div>
  );
}

function Addresses() {
  const query = useQuery({ queryKey: ['addresses'], queryFn: () => api.get<{ addresses: Address[] }>('/me/addresses') });
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);

  return (
    <section className="panel stack">
      <div className="section-head">
        <h2>{t('Saved addresses')}</h2>
        <Button variant="secondary" size="sm" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
          {t('Add address')}
        </Button>
      </div>
      <Loadable query={query}>
        {({ addresses }) =>
          addresses.length ? (
            <ul className="manage-list">
              {addresses.map((a) => (
                <li key={a.id}>
                  <div className="manage-main">
                    <strong>{t(a.label)}</strong>
                    <span className="muted">{addressText(a)}</span>
                  </div>
                  <div className="row-actions">
                    <button type="button" className="icon-btn" aria-label={t('Edit {0} address', t(a.label))} onClick={() => setEditing(a)}>
                      <Pencil size={16} />
                    </button>
                    <button type="button" className="icon-btn" aria-label={t('Delete {0} address', t(a.label))} onClick={() => setDeleting(a)}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('No saved addresses yet.')}</p>
          )
        }
      </Loadable>
      {editing && <AddressDialog address={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDialog
          title={t('Delete “{0}” address?', t(deleting.label))}
          confirmLabel={t('Delete address')}
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/me/addresses/${deleting.id}`);
            await query.refetch();
          }}
        />
      )}
    </section>
  );
}
