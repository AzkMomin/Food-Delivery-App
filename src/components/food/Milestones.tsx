// Every step of an order with its time and how long it took: for admins (and riders).
import type { OrderMilestones } from '../../../shared/types.ts';
import { duration, formatTime } from '../../lib/format.ts';

interface Row {
  label: string;
  at: string | null;
  /** How long this step took, counted from this earlier moment. */
  since?: string | null;
  sinceLabel?: string;
}

export function milestoneRows(m: OrderMilestones): Row[] {
  return [
    { label: 'Order placed', at: m.placedAt },
    {
      label: 'Restaurant accepted',
      at: m.acceptedAt,
      since: m.placedAt,
      sinceLabel: 'after the order',
    },
    {
      label: 'Rider assigned',
      at: m.riderAssignedAt,
      since: m.placedAt,
      sinceLabel: 'after the order',
    },
    {
      label: 'Food ready',
      at: m.readyAt,
      since: m.acceptedAt,
      sinceLabel: 'cooking',
    },
    {
      label: 'Rider reached the restaurant',
      at: m.reachedRestaurantAt,
      since: m.riderAssignedAt,
      sinceLabel: 'from where the rider was',
    },
    {
      label: 'Picked up',
      at: m.pickedUpAt,
      since: m.reachedRestaurantAt ?? m.riderAssignedAt,
      sinceLabel: m.reachedRestaurantAt ? 'waiting at the restaurant' : 'after assigning',
    },
    {
      label: 'Rider reached the customer',
      at: m.reachedCustomerAt,
      since: m.pickedUpAt,
      sinceLabel: 'on the road',
    },
    {
      label: 'Delivered',
      at: m.deliveredAt,
      since: m.reachedCustomerAt ?? m.pickedUpAt,
      sinceLabel: m.reachedCustomerAt ? 'at the door' : 'after pickup',
    },
  ];
}

export function Milestones({ milestones, cancelled = false }: { milestones: OrderMilestones; cancelled?: boolean }) {
  const rows = milestoneRows(milestones);
  const next = rows.find((row) => !row.at);
  return (
    <div className="milestones">
      <ol>
        {rows.map((row) => (
          <li key={row.label} className={row.at ? 'done' : row === next && !cancelled ? 'next' : ''}>
            <span className="milestone-dot" aria-hidden="true" />
            <span className="milestone-label">{row.label}</span>
            <span className="milestone-time">{row.at ? formatTime(row.at) : row === next && !cancelled ? 'Waiting' : ''}</span>
            {row.at && row.since && (
              <span className="milestone-took">
                {duration(row.since, row.at)} {row.sinceLabel}
              </span>
            )}
          </li>
        ))}
      </ol>
      {milestones.deliveredAt && (
        <p className="milestone-total">
          Order to door: <strong>{duration(milestones.placedAt, milestones.deliveredAt)}</strong>
          {milestones.pickedUpAt && (
            <>
              . Restaurant to door: <strong>{duration(milestones.pickedUpAt, milestones.deliveredAt)}</strong>
            </>
          )}
        </p>
      )}
      {cancelled && milestones.cancelledAt && <p className="milestone-total">Cancelled at {formatTime(milestones.cancelledAt)}</p>}
    </div>
  );
}
