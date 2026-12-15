import { ChartColumn, ClipboardList, CookingPot, Store, UserRound } from 'lucide-react';
import { PanelLayout } from '../../components/layout/PanelLayout.tsx';

export default function PartnerLayout() {
  return (
    <PanelLayout
      sections={[
        {
          links: [
            { to: '/partner', label: 'Orders', icon: ClipboardList, end: true },
            { to: '/partner/menu', label: 'Menu', icon: CookingPot },
            { to: '/partner/sales', label: 'Earnings', icon: ChartColumn },
            { to: '/partner/restaurant', label: 'Restaurant', icon: Store },
            { to: '/partner/account', label: 'Account', icon: UserRound },
          ],
        },
      ]}
    />
  );
}
