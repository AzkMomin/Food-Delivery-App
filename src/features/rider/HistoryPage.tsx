import { useQuery } from '@tanstack/react-query';
import type { OrderListItem, Page } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { EmptyState, Loadable, OrderStatusBadge } from '../../components/ui/Feedback.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { formatDateTime } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useRiderContext } from './RiderLayout.tsx';

export default function RiderHistoryPage() {
  const { pending } = useRiderContext();
  const { settings } = useConfig();
  usePageTitle('Delivery history', settings.appName);
  if (pending) return <>{pending}</>;
  return (
    <div>
      <PageHeader title="History" subtitle="Your last 50 deliveries." />
      <History />
    </div>
  );
}

function History() {
  const money = useMoney();
  const query = useQuery({ queryKey: ['rider-history'], queryFn: () => api.get<Page<OrderListItem>>('/rider/orders/history') });
  return (
    <Loadable query={query}>
      {({ items }) =>
        items.length ? (
          <ul className="manage-list panel">
            {items.map((order) => (
              <li key={order.id}>
                <div className="manage-main">
                  <strong>
                    #{order.id} {order.restaurantName}
                  </strong>
                  <span className="muted">
                    {formatDateTime(order.placedAt)}, order value {money(order.total ?? 0)}
                  </span>
                </div>
                <OrderStatusBadge status={order.status} hasRider />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No deliveries yet" text="Orders you deliver show up here." />
        )
      }
    </Loadable>
  );
}
