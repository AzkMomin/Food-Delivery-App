// Everything we know about one customer, for admins and owners.
import { useQuery } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { DIETS, LANGUAGES, MEALS, TASTES } from '../../../shared/constants.ts';
import type { CustomerDetail } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { formatDate, formatDateTime } from '../../lib/format.ts';
import { addressText } from '../customer/AddressDialog.tsx';

const DIET_LABEL = { veg: 'Veg', nonveg: 'Non-veg' } as const;

export function CustomerDialog({ id, name, onClose }: { id: number; name: string; onClose: () => void }) {
  const query = useQuery({ queryKey: ['admin-customer', id], queryFn: () => api.get<{ customer: CustomerDetail }>(`/admin/customers/${id}`) });
  return (
    <Modal title={name} onClose={onClose}>
      <Loadable query={query}>
        {({ customer: { user, preferences, addresses, orders, favouriteRestaurants, rewards, referredBy } }) => (
          <dl className="detail-list">
            <Row label="Mobile number">
              <a className="call-link" href={`tel:${user.phone}`}>
                <Phone size={14} aria-hidden="true" /> {user.phone}
              </a>
            </Row>
            {user.email && <Row label="Email">{user.email}</Row>}
            <Row label="Language">{LANGUAGES.find((l) => l.id === user.language)?.english}</Row>
            <Row label="Eats">
              {preferences ? DIETS.filter((d) => preferences.diet.includes(d)).map((d) => DIET_LABEL[d]).join(' and ') : 'Not told us yet'}
            </Row>
            <Row label="Likes">
              {TASTES.filter((taste) => preferences?.tastes.includes(taste.id)).map((taste) => taste.label).join(', ') || 'Not told us yet'}
            </Row>
            {preferences && (
              <Row label="Meal suggestions">
                {MEALS.filter((m) => preferences.mealAlerts.includes(m.id)).map((m) => m.label).join(', ') || 'None'}
              </Row>
            )}
            <Row label="Orders">
              {orders.total ? `${orders.total} placed, ${orders.delivered} delivered, ${orders.cancelled} cancelled. Last on ${formatDateTime(orders.lastAt!)}` : 'None yet'}
            </Row>
            {favouriteRestaurants.length > 0 && <Row label="Orders most from">{favouriteRestaurants.join(', ')}</Row>}
            <Row label="Points">
              {rewards.balance} points. Code {rewards.code}, used by {rewards.friendsJoined} {rewards.friendsJoined === 1 ? 'friend' : 'friends'}.
              {referredBy && <> Joined with {referredBy}'s code.</>}
            </Row>
            <Row label="Addresses">
              {addresses.length ? (
                <ul>
                  {addresses.map((a) => (
                    <li key={a.id}>
                      <strong>{a.label}:</strong> {addressText(a)}
                    </li>
                  ))}
                </ul>
              ) : (
                'None saved'
              )}
            </Row>
            <Row label="Joined">{formatDate(user.createdAt)}</Row>
          </dl>
        )}
      </Loadable>
    </Modal>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
