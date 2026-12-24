// Loading, empty and error states, plus status badges.
import type { UseQueryResult } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { ADMIN_STATUS_LABELS, STATUS_LABELS, type OrderStatus } from '../../../shared/constants.ts';
import { errorMessage } from '../../api/client.ts';
import { BowlMark } from '../Logo.tsx';
import { Button } from './Button.tsx';
import { orderTone, RIDER_ASSIGNED_LABEL } from '../../lib/orderTone.ts';
import { t } from '../../lib/i18n.ts';

export function Spinner({ label = t('Loading') }: { label?: string }) {
  return (
    <div className="spinner" role="status">
      <LoaderCircle className="spin" size={28} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function PageSpinner() {
  return (
    <div className="page-spinner">
      <Spinner />
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <BowlMark className="empty-art" />
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <p>{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t('Try again')}
        </Button>
      )}
    </div>
  );
}

/** Shows a spinner or error until the data has arrived. */
export function Loadable<T>({ query, children, skeleton }: { query: UseQueryResult<T>; children: (data: T) => ReactNode; skeleton?: ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <>{skeleton ?? <PageSpinner />}</>;
}

export type Tone = 'green' | 'amber' | 'red' | 'blue' | 'grey';

export function Badge({ tone = 'grey', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

/** The order's stage in its colour (see src/lib/orderTone.ts). */
export function OrderStatusBadge({ status, hasRider = false }: { status: OrderStatus; hasRider?: boolean }) {
  const tone = orderTone(status, hasRider);
  const label = tone === 'assigned' && status !== 'ready' ? RIDER_ASSIGNED_LABEL : STATUS_LABELS[status];
  return <span className={`badge badge-order tone-${tone}`}>{t(label)}</span>;
}

/** For admins: always the order's own status. The rider is shown next to it. */
export function AdminStatusBadge({ status, hasRider }: { status: OrderStatus; hasRider: boolean }) {
  return <span className={`badge badge-order tone-${orderTone(status, hasRider)}`}>{ADMIN_STATUS_LABELS[status]}</span>;
}
