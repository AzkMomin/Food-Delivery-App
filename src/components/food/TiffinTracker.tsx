// Order progress drawn as a tiffin box that fills one compartment at a time.
import type { OrderStatus } from '../../../shared/constants.ts';
import type { OrderDetail } from '../../../shared/types.ts';
import { formatTime } from '../../lib/format.ts';

const TIERS: { label: string; statuses: OrderStatus[] }[] = [
  { label: 'Order placed', statuses: ['placed'] },
  { label: 'Accepted', statuses: ['accepted'] },
  { label: 'Cooking', statuses: ['preparing', 'ready'] },
  { label: 'On the way', statuses: ['picked_up'] },
  { label: 'Delivered', statuses: ['delivered'] },
];

export function statusHeadline(order: OrderDetail): string {
  const rider = order.rider?.name.split(' ')[0];
  switch (order.status) {
    case 'placed':
      return 'Waiting for the restaurant to accept';
    case 'accepted':
      return 'The restaurant accepted your order';
    case 'preparing':
      return 'Your food is being cooked';
    case 'ready':
      return rider ? `Packed. ${rider} is picking it up` : 'Packed and waiting for a rider';
    case 'picked_up':
      return rider ? `${rider} is bringing your food` : 'Your food is on the way';
    case 'delivered':
      return 'Delivered. Enjoy your meal!';
    case 'cancelled':
      return 'This order was cancelled';
    case 'rejected':
      return 'The restaurant could not take this order';
  }
}

export function TiffinTracker({ order }: { order: OrderDetail }) {
  const reached = TIERS.findIndex((tier) => tier.statuses.includes(order.status));
  if (reached < 0) return null; // cancelled or rejected orders show a message instead
  return (
    <div className="tiffin">
      <div className="tiffin-handle" aria-hidden="true" />
      <ol aria-label="Order progress">
        {TIERS.map((tier, index) => {
          const state = order.status === 'delivered' || index < reached ? 'done' : index === reached ? 'current' : 'todo';
          const event = state === 'todo' ? undefined : order.events.find((e) => tier.statuses.includes(e.status));
          return (
            <li key={tier.label} className={`tier tier-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
              <span>{tier.label}</span>
              {event && <time dateTime={event.at}>{formatTime(event.at)}</time>}
              <span className="sr-only">{state === 'done' ? '(done)' : state === 'current' ? '(now)' : '(not yet)'}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
