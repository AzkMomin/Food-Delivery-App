import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ORDER_STATUSES, STATUS_LABELS } from '../../../shared/constants.ts';
import type { OrderListItem, Page } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { EmptyState, Loadable, OrderStatusBadge } from '../../components/ui/Feedback.tsx';
import { PageHeader, Pagination } from '../../components/ui/Misc.tsx';
import { formatDateTime } from '../../lib/format.ts';
import { useDebounced, usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig, useMoney } from '../../state/config.tsx';
import { OrderDialog } from './OrderDialog.tsx';

export default function AdminOrdersPage() {
  const { settings } = useConfig();
  const { user } = useAuth();
  const money = useMoney();
  const showTotals = user?.role === 'owner';
  usePageTitle('Orders', settings.appName);

  // Filters live in the address bar so links and the back button work.
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'active';
  const page = Number(params.get('page')) || 1;
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebounced(search.trim());
  const [openId, setOpenId] = useState<number | null>(null);

  function update(changes: Record<string, string>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
        return next;
      },
      { replace: true },
    );
  }
  useEffect(() => {
    if (q !== (params.get('q') ?? '')) update({ q, page: '' });
  }, [q]);

  const query = useQuery({
    queryKey: ['admin-orders', status, q, page],
    queryFn: () => api.get<Page<OrderListItem>>(`/admin/orders?${new URLSearchParams({ status, q, page: String(page) })}`),
    refetchInterval: 10_000,
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <PageHeader title="Orders" />
      <div className="toolbar">
        <label className="search-box">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">Search orders</span>
          <input type="search" placeholder="Order no, phone or name" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          <span className="sr-only">Status</span>
          <select className="input" value={status} onChange={(e) => update({ status: e.target.value, page: '' })}>
            <option value="active">In progress</option>
            <option value="all">All orders</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <Loadable query={query}>
        {({ items, total }) =>
          items.length ? (
            <div className="panel">
              <table className="data-table clickable">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Placed</th>
                    <th>Restaurant</th>
                    <th>Customer</th>
                    <th>Rider</th>
                    <th>Status</th>
                    {showTotals && <th className="num">Total</th>}
                  </tr>
                </thead>
                <tbody>
                  {items.map((order) => (
                    <tr key={order.id} onClick={() => setOpenId(order.id)}>
                      <td data-label="Order">
                        <button type="button" className="link-button" onClick={() => setOpenId(order.id)}>
                          #{order.id}
                        </button>
                      </td>
                      <td data-label="Placed" className="nowrap">{formatDateTime(order.placedAt)}</td>
                      <td data-label="Restaurant">{order.restaurantName}</td>
                      <td data-label="Customer">{order.customerName}</td>
                      <td data-label="Rider">{order.riderName ?? <span className="muted">Not assigned</span>}</td>
                      <td data-label="Status">
                        <OrderStatusBadge status={order.status} />
                      </td>
                      {showTotals && (
                        <td data-label="Total" className="num">
                          {money(order.total ?? 0)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination page={page} pageSize={25} total={total} onChange={(p) => update({ page: String(p) })} />
            </div>
          ) : (
            <EmptyState title="No orders match" text={status === 'active' && !q ? 'Orders in progress appear here.' : 'Try another search or status.'} />
          )
        }
      </Loadable>

      {openId !== null && <OrderDialog id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
