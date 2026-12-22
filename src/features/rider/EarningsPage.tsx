import { useQuery } from '@tanstack/react-query';
import type { RiderEarnings } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader, StatTile } from '../../components/ui/Misc.tsx';
import { plural } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useRiderContext } from './RiderLayout.tsx';
import { t } from '../../lib/i18n.ts';

export default function RiderEarningsPage() {
  const { pending } = useRiderContext();
  const { settings } = useConfig();
  usePageTitle(t('Earnings'), settings.appName);
  if (pending) return <>{pending}</>;
  return (
    <div>
      <PageHeader title={t('Earnings')} />
      <Earnings />
    </div>
  );
}

function Earnings() {
  const money = useMoney();
  const query = useQuery({ queryKey: ['rider-earnings'], queryFn: () => api.get<{ earnings: RiderEarnings }>('/rider/earnings') });
  return (
    <Loadable query={query}>
      {({ earnings }) => (
        <div className="stack">
          <div className="stats">
            {(
              [
                [t('Today'), earnings.today],
                [t('Last 7 days'), earnings.week],
                [t('Last 30 days'), earnings.month],
                [t('All time'), earnings.allTime],
              ] as const
            ).map(([label, period]) => (
              <StatTile key={label} label={label} value={money(period.earnings)} hint={plural(period.deliveries, 'delivery', 'deliveries')} />
            ))}
          </div>
          <section className="panel">
            <h2>{t('Settlement')}</h2>
            <dl className="bill">
              <div>
                <dt>{t('Earnings not yet paid to you')}</dt>
                <dd>{money(earnings.unpaid)}</dd>
              </div>
              <div>
                <dt>{t('Earnings already paid')}</dt>
                <dd>{money(earnings.paidOut)}</dd>
              </div>
              <div>
                <dt>{t('Cash you hold from customers')}</dt>
                <dd>{money(earnings.cashInHand)}</dd>
              </div>
            </dl>
            <p className="muted small">{t('Hand collected cash to the office. It is recorded against your account there.')}</p>
          </section>
        </div>
      )}
    </Loadable>
  );
}
