// Every step of an order with its time and how long it took: for admins (and riders).
import type { OrderMilestones } from '../../../shared/types.ts';
import { duration, formatTime } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';

interface Row {
  label: string;
  at: string | null;
  /** How long this step took, counted from this earlier moment. */
  since?: string | null;
  sinceLabel?: string;
}

export function milestoneRows(m: OrderMilestones): Row[] {
  return [
    { label: t('Order placed'), at: m.placedAt },
    {
      label: t('Approved by the admin'),
      at: m.approvedAt,
      since: m.placedAt,
      sinceLabel: t('after the order'),
    },
    {
      label: t('Restaurant accepted'),
      at: m.acceptedAt,
      since: m.approvedAt ?? m.placedAt,
      sinceLabel: m.approvedAt ? t('after approval') : t('after the order'),
    },
    {
      label: t('Rider assigned'),
      at: m.riderAssignedAt,
      since: m.placedAt,
      sinceLabel: t('after the order'),
    },
    {
      label: t('Food ready'),
      at: m.readyAt,
      since: m.acceptedAt,
      sinceLabel: t('cooking'),
    },
    {
      label: t('Rider reached the restaurant'),
      at: m.reachedRestaurantAt,
      since: m.riderAssignedAt,
      sinceLabel: t('from where the rider was'),
    },
    {
      label: t('Picked up'),
      at: m.pickedUpAt,
      since: m.reachedRestaurantAt ?? m.riderAssignedAt,
      sinceLabel: m.reachedRestaurantAt ? t('waiting at the restaurant') : t('after assigning'),
    },
    {
      label: t('Rider reached the customer'),
      at: m.reachedCustomerAt,
      since: m.pickedUpAt,
      sinceLabel: t('on the road'),
    },
    {
      label: t('Delivered'),
      at: m.deliveredAt,
      since: m.reachedCustomerAt ?? m.pickedUpAt,
      sinceLabel: m.reachedCustomerAt ? t('at the door') : t('after pickup'),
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
            <span className="milestone-time">{row.at ? formatTime(row.at) : row === next && !cancelled ? t('Waiting') : ''}</span>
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
          {t('Order to door:')} <strong>{duration(milestones.placedAt, milestones.deliveredAt)}</strong>
          {milestones.pickedUpAt && (
            <>
              . {t('Restaurant to door:')} <strong>{duration(milestones.pickedUpAt, milestones.deliveredAt)}</strong>
            </>
          )}
        </p>
      )}
      {cancelled && milestones.cancelledAt && <p className="milestone-total">{t('Cancelled at {0}', formatTime(milestones.cancelledAt))}</p>}
    </div>
  );
}
