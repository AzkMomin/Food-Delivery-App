import { useQuery } from '@tanstack/react-query';
import type { OrderListItem, Page } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { EmptyState, Loadable, OrderStatusBadge } from '../../components/ui/Feedback.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { formatDateTime } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useRiderContext } from './RiderLayout.tsx';
import { t } from '../../lib/i18n.ts';

export default function RiderHistoryPage() {
  const { pending } = useRiderContext();
  const { settings } = useConfig();
  usePageTitle(t('Delivery history'), settings.appName);
  if (pending) return <>{pending}</>;
  return (
    <div>
      <PageHeader title={t('History')} subtitle={t('Your last 50 deliveries.')} />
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
                    #{order.orderNo} {order.restaurantName}
                  </strong>
                  <span className="muted">{t('{0}, order value {1}', formatDateTime(order.placedAt), money(order.total ?? 0))}</span>
                </div>
                <OrderStatusBadge status={order.status} hasRider />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={t('No deliveries yet')} text={t('Orders you deliver show up here.')} />
        )
      }
    </Loadable>
  );
}
