// Order progress drawn as a tiffin box that fills one compartment at a time.
import type { OrderStatus } from '../../../shared/constants.ts';
import type { OrderDetail } from '../../../shared/types.ts';
import { formatTime } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';

const TIERS: { label: string; statuses: OrderStatus[] }[] = [
  { label: t('Order placed'), statuses: ['pending', 'placed'] },
  { label: t('Confirmed'), statuses: ['accepted'] },
  { label: t('Cooking'), statuses: ['preparing', 'ready'] },
  { label: t('On the way'), statuses: ['picked_up'] },
  { label: t('Delivered'), statuses: ['delivered'] },
];

export function statusHeadline(order: OrderDetail): string {
  const rider = order.rider?.name.split(' ')[0];
  switch (order.status) {
    case 'pending':
      return t('Order received. We are checking it');
    case 'placed':
      return t('Approved. Waiting for the restaurant to accept');
    case 'accepted':
      return t('Your order is confirmed');
    case 'preparing':
      return t('Your food is being cooked');
    case 'ready':
      return rider ? t('Packed. {0} is picking it up', rider) : t('Packed and waiting for a rider');
    case 'picked_up':
      return rider ? t('{0} is bringing your food', rider) : t('Your food is on the way');
    case 'delivered':
      return t('Delivered. Enjoy your meal!');
    case 'cancelled':
      return t('This order was cancelled');
    case 'rejected':
      return t('The restaurant could not take this order');
  }
}

export function TiffinTracker({ order }: { order: OrderDetail }) {
  const reached = TIERS.findIndex((tier) => tier.statuses.includes(order.status));
  if (reached < 0) return null; // cancelled or rejected orders show a message instead
  return (
    <div className="tiffin">
      <div className="tiffin-handle" aria-hidden="true" />
      <ol aria-label={t('Order progress')}>
        {TIERS.map((tier, index) => {
          const state = order.status === 'delivered' || index < reached ? 'done' : index === reached ? 'current' : 'todo';
          const event = state === 'todo' ? undefined : order.events.find((e) => tier.statuses.includes(e.status));
          return (
            <li key={tier.label} className={`tier tier-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
              <span>{tier.label}</span>
              {event && <time dateTime={event.at}>{formatTime(event.at)}</time>}
              <span className="sr-only">{state === 'done' ? t('(done)') : state === 'current' ? t('(now)') : t('(not yet)')}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
