import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { isActiveStatus } from '../../../shared/constants.ts';
import type { OrderListItem, Page } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { FoodArt } from '../../components/food/FoodArt.tsx';
import { buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable, OrderStatusBadge } from '../../components/ui/Feedback.tsx';
import { PageHeader, Pagination } from '../../components/ui/Misc.tsx';
import { formatDateTime } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { orderTone } from '../../lib/orderTone.ts';
import { t } from '../../lib/i18n.ts';

export default function OrdersPage() {
  const { settings } = useConfig();
  const money = useMoney();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['orders', page],
    queryFn: () => api.get<Page<OrderListItem>>(`/me/orders?page=${page}`),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.items.some((o) => isActiveStatus(o.status)) ? 15_000 : false),
  });
  usePageTitle(t('My orders'), settings.appName);

  return (
    <div>
      <PageHeader title={t('My orders')} />
      <Loadable query={query}>
        {({ items, total }) =>
          items.length ? (
            <>
              <ul className="order-list">
                {items.map((order) => (
                  <li key={order.id} className={`panel order-row tone-${orderTone(order.status, Boolean(order.riderId))}`}>
                    <FoodArt src={order.restaurantImageUrl} name={order.restaurantName} hints={order.restaurantCuisines} />
                    <div className="order-row-main">
                      <div className="order-row-title">
                        <h2>{order.restaurantName}</h2>
                        <OrderStatusBadge status={order.status} hasRider={Boolean(order.riderId)} />
                      </div>
                      <p>{order.itemsSummary}</p>
                      <p className="muted small">{t('{0}, order #{1}', formatDateTime(order.placedAt), order.orderNo)}</p>
                    </div>
                    <div className="order-row-side">
                      <strong>{money(order.total ?? 0)}</strong>
                      <Link className={buttonClass({ variant: 'secondary', size: 'sm' })} to={`/orders/${order.id}`}>
                        {isActiveStatus(order.status)
                          ? t('Track order')
                          : order.status === 'delivered' && !order.hasReview
                            ? t('Rate and reorder')
                            : t('View details')}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination page={page} pageSize={20} total={total} onChange={setPage} />
            </>
          ) : (
            <EmptyState
              title={t('No orders yet')}
              text={t('Your orders and their progress will show here.')}
              action={
                <Link className={buttonClass()} to="/">
                  {t('Find food')}
                </Link>
              }
            />
          )
        }
      </Loadable>
    </div>
  );
}
