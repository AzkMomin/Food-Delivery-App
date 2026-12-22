// Admin and owner share this shell. Owners also get the money and staff pages.
import { useQuery } from '@tanstack/react-query';
import { Bike, ChartColumn, ClipboardList, HandCoins, LayoutDashboard, MessageSquareText, Settings, ShieldCheck, Store, TicketPercent, UserRound, Users, KeyRound } from 'lucide-react';
import type { AdminOverview } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { PanelLayout, type NavSection } from '../../components/layout/PanelLayout.tsx';
import { useAuth } from '../../state/auth.tsx';

export function useOverview() {
  return useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api.get<{ overview: AdminOverview }>('/admin/overview'),
    refetchInterval: 20_000,
  });
}

export default function AdminLayout() {
  const { user } = useAuth();
  const overview = useOverview().data?.overview;
  const owner = user?.role === 'owner';

  const sections: NavSection[] = [
    ...(owner
      ? [
          {
            title: 'Owner',
            links: [
              { to: '/owner/sales', label: 'Sales', icon: ChartColumn },
              { to: '/owner/payouts', label: 'Payouts', icon: HandCoins },
              { to: '/owner/staff', label: 'Staff', icon: ShieldCheck },
              { to: '/owner/login-codes', label: 'Login codes', icon: KeyRound },
              { to: '/owner/settings', label: 'Settings', icon: Settings },
            ],
          },
        ]
      : []),
    {
      title: owner ? 'Operations' : undefined,
      links: [
        { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/admin/orders', label: 'Orders', icon: ClipboardList, badge: overview?.unassignedOrders },
        { to: '/admin/restaurants', label: 'Restaurants', icon: Store, badge: overview?.pendingRestaurants },
        { to: '/admin/riders', label: 'Riders', icon: Bike, badge: overview?.pendingRiders },
        { to: '/admin/customers', label: 'Customers', icon: Users },
        { to: '/admin/coupons', label: 'Coupons', icon: TicketPercent },
        { to: '/admin/reviews', label: 'Reviews', icon: MessageSquareText },
        { to: '/admin/account', label: 'Account', icon: UserRound },
      ],
    },
  ];

  return <PanelLayout sections={sections} />;
}
