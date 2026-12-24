import { ChartColumn, ClipboardList, CookingPot, Store, UserRound } from 'lucide-react';
import { t } from '../../lib/i18n.ts';
import { PartnerAlert } from './partnerAlerts.tsx';
import { PanelLayout } from '../../components/layout/PanelLayout.tsx';

export default function PartnerLayout() {
  return (
    <>
      <PartnerAlert />
      <PanelLayout
        sections={[
          {
            links: [
              { to: '/partner', label: t('Orders'), icon: ClipboardList, end: true },
              { to: '/partner/menu', label: t('Menu'), icon: CookingPot },
              { to: '/partner/sales', label: t('Earnings'), icon: ChartColumn },
              { to: '/partner/restaurant', label: t('Restaurant'), icon: Store },
              { to: '/partner/account', label: t('Account'), icon: UserRound },
            ],
          },
        ]}
      />
    </>
  );
}
