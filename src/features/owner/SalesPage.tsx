// Business-wide sales. Only owners can open this page or its data.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import type { SalesReport } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { DailyChart } from '../../components/charts/DailyChart.tsx';
import { buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader, Segmented, StatTile } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useShortMoney } from '../../lib/money.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { DateRange, defaultPeriod, periodQuery } from '../shared/DateRange.tsx';

type Measure = 'netRevenue' | 'grossValue' | 'orders';
const MEASURE_TITLES: Record<Measure, string> = {
  netRevenue: 'Net revenue per day',
  grossValue: 'Order value per day',
  orders: 'Delivered orders per day',
};

export default function OwnerSalesPage() {
  const { settings } = useConfig();
  const money = useMoney();
  const shortMoney = useShortMoney();
  usePageTitle('Sales', settings.appName);
  const [period, setPeriod] = useState(defaultPeriod);
  const [measure, setMeasure] = useState<Measure>('netRevenue');
  const search = periodQuery(period);
  const query = useQuery({
    queryKey: ['owner-sales', search],
    queryFn: () => api.get<{ report: SalesReport }>(`/owner/sales?${search}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  return (
    <div>
      <PageHeader
        title="Sales"
        subtitle="Money figures count delivered orders."
        actions={
          <a className={buttonClass({ variant: 'secondary' })} href={`/api/owner/sales.csv?${search}`} download>
            <Download size={16} aria-hidden="true" />
            <span>Download CSV</span>
          </a>
        }
      />
      <DateRange value={period} onChange={setPeriod} />
      <Loadable query={query}>
        {({ report }) => {
          const t = report.totals;
          return (
            <div className={`stack ${query.isPlaceholderData ? 'is-loading' : ''}`}>
              <div className="stats">
                <StatTile label="Net revenue" value={money(t.netRevenue)} hint="What the platform keeps" />
                <StatTile label="Order value" value={money(t.grossValue)} hint="Paid by customers" />
                <StatTile label="Orders delivered" value={t.delivered} hint={`${t.orders} placed, ${t.cancelled} cancelled`} />
                <StatTile label="Average order" value={money(t.averageOrderValue)} />
              </div>

              <section className="panel">
                <Segmented
                  label="Chart shows"
                  value={measure}
                  onChange={setMeasure}
                  options={[
                    { value: 'netRevenue', label: 'Net revenue' },
                    { value: 'grossValue', label: 'Order value' },
                    { value: 'orders', label: 'Orders' },
                  ]}
                />
                <DailyChart
                  label={MEASURE_TITLES[measure]}
                  data={report.daily.map((d) => ({ date: d.date, value: d[measure] }))}
                  format={measure === 'orders' ? (v) => String(v) : money}
                  formatAxis={measure === 'orders' ? (v) => (Number.isInteger(v) ? String(v) : '') : shortMoney}
                />
              </section>

              <div className="two-columns">
                <section className="panel">
                  <h2>How net revenue adds up</h2>
                  <dl className="bill">
                    <div>
                      <dt>Commission from restaurants</dt>
                      <dd>{money(t.commission)}</dd>
                    </div>
                    <div>
                      <dt>Delivery fees</dt>
                      <dd>{money(t.deliveryFees)}</dd>
                    </div>
                    <div>
                      <dt>Platform fees</dt>
                      <dd>{money(t.platformFees)}</dd>
                    </div>
                    <div>
                      <dt>Coupons and points</dt>
                      <dd>{money(-t.discounts)}</dd>
                    </div>
                    <div>
                      <dt>Rider payouts</dt>
                      <dd>{money(-t.riderPayouts)}</dd>
                    </div>
                    <div className="bill-total">
                      <dt>Net revenue</dt>
                      <dd>{money(t.netRevenue)}</dd>
                    </div>
                  </dl>
                </section>
                <section className="panel">
                  <h2>What customers paid</h2>
                  <dl className="bill">
                    <div>
                      <dt>Food</dt>
                      <dd>{money(t.itemSales)}</dd>
                    </div>
                    <div>
                      <dt>Coupons and points</dt>
                      <dd>{money(-t.discounts)}</dd>
                    </div>
                    <div>
                      <dt>Delivery and platform fees</dt>
                      <dd>{money(t.deliveryFees + t.platformFees)}</dd>
                    </div>
                    {t.tax > 0 && (
                      <div>
                        <dt>Tax (older orders)</dt>
                        <dd>{money(t.tax)}</dd>
                      </div>
                    )}
                    <div className="bill-total">
                      <dt>Order value</dt>
                      <dd>{money(t.grossValue)}</dd>
                    </div>
                  </dl>
                </section>
              </div>

              <section className="panel">
                <h2>By restaurant</h2>
                {report.byRestaurant.length ? (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Restaurant</th>
                        <th className="num">Orders</th>
                        <th className="num">Food sales</th>
                        <th className="num">Commission</th>
                        <th className="num">Restaurant share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byRestaurant.map((r) => (
                        <tr key={r.restaurantId}>
                          <td data-label="Restaurant">{r.name}</td>
                          <td data-label="Orders" className="num">
                            {r.orders}
                          </td>
                          <td data-label="Food sales" className="num">
                            {money(r.itemSales)}
                          </td>
                          <td data-label="Commission" className="num">
                            {money(r.commission)}
                          </td>
                          <td data-label="Restaurant share" className="num">
                            {money(r.partnerEarnings)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <EmptyState title="No delivered orders in this period" />
                )}
              </section>

              {report.topItems.length > 0 && (
                <section className="panel">
                  <h2>Top dishes</h2>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Dish</th>
                        <th>Restaurant</th>
                        <th className="num">Sold</th>
                        <th className="num">Sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.topItems.map((item) => (
                        <tr key={`${item.restaurantName}:${item.name}`}>
                          <td data-label="Dish">{item.name}</td>
                          <td data-label="Restaurant">{item.restaurantName}</td>
                          <td data-label="Sold" className="num">
                            {item.quantity}
                          </td>
                          <td data-label="Sales" className="num">
                            {money(item.sales)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
            </div>
          );
        }}
      </Loadable>
    </div>
  );
}
