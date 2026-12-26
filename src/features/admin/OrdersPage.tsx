import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search, UserRoundCog } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ACTIVE_ORDER_STATUSES, ADMIN_STATUS_LABELS, canAssignRider, ORDER_STATUSES, type OrderStatus } from '../../../shared/constants.ts';
import type { OrderListItem, Page } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable, AdminStatusBadge } from '../../components/ui/Feedback.tsx';
import { ChipTabs, PageHeader, Pagination } from '../../components/ui/Misc.tsx';
import { formatDateTime } from '../../lib/format.ts';
import { orderTone } from '../../lib/orderTone.ts';
import { useDebounced, usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig, useMoney } from '../../state/config.tsx';
import { ApprovalButtons, useRefreshOrders } from './ApprovalButtons.tsx';
import { AssignRiderDialog } from './AssignRiderDialog.tsx';

/** `counts`: how many orders have each status, for the same search. */
type OrdersPageData = Page<OrderListItem> & { counts: Partial<Record<OrderStatus, number>> };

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
  const navigate = useNavigate();
  const refresh = useRefreshOrders();
  const [assigning, setAssigning] = useState<{ orderId: number; orderNo: string; riderId: number | null } | null>(null);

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
    queryFn: () => api.get<OrdersPageData>(`/admin/orders?${new URLSearchParams({ status, q, page: String(page) })}`),
    refetchInterval: 10_000,
    placeholderData: keepPreviousData,
  });
  const countOf = (statuses: readonly OrderStatus[]) => statuses.reduce((sum, s) => sum + (query.data?.counts[s] ?? 0), 0);

  return (
    <div>
      <PageHeader title="Orders" />
      <div className="toolbar">
        <label className="search-box">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">Search orders</span>
          <input type="search" placeholder="Order no, phone or name" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>
      <ChipTabs
        label="Status"
        value={status}
        onChange={(value) => update({ status: value, page: '' })}
        options={[
          { value: 'active', label: 'In progress', count: countOf(ACTIVE_ORDER_STATUSES) },
          { value: 'all', label: 'All orders', count: countOf(ORDER_STATUSES) },
          ...ORDER_STATUSES.map((s) => ({ value: s, label: ADMIN_STATUS_LABELS[s], count: countOf([s]) })),
        ]}
      />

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
                    <tr
                      key={order.id}
                      className={`table-order tone-${orderTone(order.status, Boolean(order.riderId))}`}
                      onClick={() => navigate(`/admin/orders/${order.id}`)}
                    >
                      <td data-label="Order" className="nowrap">
                        <Link to={`/admin/orders/${order.id}`} onClick={(e) => e.stopPropagation()}>
                          #{order.orderNo}
                        </Link>
                      </td>
                      <td data-label="Placed" className="nowrap">
                        {formatDateTime(order.placedAt)}
                      </td>
                      <td data-label="Restaurant">{order.restaurantName}</td>
                      <td data-label="Customer">{order.customerName}</td>
                      <td data-label="Rider">
                        <span className="rider-cell">
                          {order.riderName ?? (
                            <span className="muted">
                              {order.status === 'pending' || order.status === 'placed' ? 'After the restaurant accepts' : 'Not assigned'}
                            </span>
                          )}
                          {canAssignRider(order.status) && order.status !== 'picked_up' && (
                            <Button
                              size="sm"
                              variant={order.riderId ? 'ghost' : 'secondary'}
                              icon={<UserRoundCog size={15} />}
                              onClick={(e) => {
                                e.stopPropagation();
                                setAssigning({ orderId: order.id, orderNo: order.orderNo, riderId: order.riderId });
                              }}
                            >
                              {order.riderId ? 'Change' : 'Assign rider'}
                            </Button>
                          )}
                        </span>
                      </td>
                      <td data-label="Status">
                        <AdminStatusBadge status={order.status} hasRider={Boolean(order.riderId)} />
                        {order.status === 'pending' && <ApprovalButtons id={order.id} orderNo={order.orderNo} />}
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
            <EmptyState
              title="No orders match"
              text={status === 'active' && !q ? 'Orders in progress appear here.' : 'Try another search or status.'}
            />
          )
        }
      </Loadable>
      {assigning && (
        <AssignRiderDialog
          orderId={assigning.orderId}
          orderNo={assigning.orderNo}
          currentRiderId={assigning.riderId}
          onClose={() => setAssigning(null)}
          onDone={refresh}
        />
      )}
    </div>
  );
}
