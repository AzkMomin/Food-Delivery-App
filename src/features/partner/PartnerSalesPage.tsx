// The restaurant's own earnings. Platform-wide sales are for owners only.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { PartnerSalesReport } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { DailyChart } from '../../components/charts/DailyChart.tsx';
import { EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader, Segmented, StatTile } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useShortMoney } from '../../lib/money.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig, useMoney } from '../../state/config.tsx';
import { DateRange, defaultPeriod, periodQuery } from '../shared/DateRange.tsx';
import { PartnerPending } from './PendingNotice.tsx';

export default function PartnerSalesPage() {
  const { user } = useAuth();
  const { settings } = useConfig();
  usePageTitle('Earnings', settings.appName);
  if (user?.status === 'pending') return <PartnerPending />;
  return <Earnings />;
}

function Earnings() {
  const money = useMoney();
  const shortMoney = useShortMoney();
  const [period, setPeriod] = useState(defaultPeriod);
  const [measure, setMeasure] = useState<'netEarnings' | 'itemSales' | 'orders'>('netEarnings');
  const search = periodQuery(period);
  const query = useQuery({
    queryKey: ['partner-sales', search],
    queryFn: () => api.get<{ report: PartnerSalesReport }>(`/partner/sales?${search}`),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <PageHeader title="Earnings" subtitle="Delivered orders only." />
      <DateRange value={period} onChange={setPeriod} />
      <Loadable query={query}>
        {({ report }) => (
          <div className={`stack ${query.isPlaceholderData ? 'is-loading' : ''}`}>
            <div className="stats">
              <StatTile label="Your earnings" value={money(report.totals.netEarnings)} hint="Food sales minus commission" />
              <StatTile label="Food sales" value={money(report.totals.itemSales)} />
              <StatTile label="Commission" value={money(report.totals.commission)} />
              <StatTile label="Orders delivered" value={report.totals.orders} hint={`Average ${money(report.totals.averageOrderValue)}`} />
            </div>

            <section className="panel">
              <Segmented
                label="Chart shows"
                value={measure}
                onChange={setMeasure}
                options={[
                  { value: 'netEarnings', label: 'Earnings' },
                  { value: 'itemSales', label: 'Food sales' },
                  { value: 'orders', label: 'Orders' },
                ]}
              />
              <DailyChart
                label={measure === 'orders' ? 'Orders per day' : measure === 'itemSales' ? 'Food sales per day' : 'Earnings per day'}
                data={report.daily.map((d) => ({ date: d.date, value: d[measure] }))}
                format={measure === 'orders' ? (v) => String(v) : money}
                formatAxis={measure === 'orders' ? (v) => (Number.isInteger(v) ? String(v) : '') : shortMoney}
              />
            </section>

            <section className="panel">
              <h2>Balance</h2>
              <div className="stats compact">
                <StatTile label="Earned so far" value={money(report.balance.earned)} />
                <StatTile label="Paid to you" value={money(report.balance.paid)} />
                <StatTile label="To be paid" value={money(report.balance.outstanding)} />
              </div>
            </section>

            <section className="panel">
              <h2>Best sellers</h2>
              {report.topItems.length ? (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Dish</th>
                      <th className="num">Sold</th>
                      <th className="num">Sales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.topItems.map((item) => (
                      <tr key={item.name}>
                        <td data-label="Dish">{item.name}</td>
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
              ) : (
                <EmptyState title="No delivered orders in this period" />
              )}
            </section>
          </div>
        )}
      </Loadable>
    </div>
  );
}
