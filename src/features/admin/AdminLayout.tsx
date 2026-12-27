// Admin and owner share this shell. Owners also get the money and staff pages.
import { useQuery } from '@tanstack/react-query';
import {
  Banknote,
  Building2,
  Bike,
  ChartColumn,
  ClipboardList,
  HandCoins,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  ShieldCheck,
  Store,
  TicketPercent,
  UserRound,
  Users,
  KeyRound,
} from 'lucide-react';
import type { AdminOverview } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { PanelLayout, type NavSection } from '../../components/layout/PanelLayout.tsx';
import { inBackground, useStayAwake } from '../../lib/stayAwake.ts';
import { StaffAlert } from './staffAlerts.tsx';
import { useAuth } from '../../state/auth.tsx';

export function useOverview() {
  return useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      if (inBackground()) return (await import('../../lib/nativeHttp.ts')).nativeRequest<{ overview: AdminOverview }>('GET', '/admin/overview');
      return api.get<{ overview: AdminOverview }>('/admin/overview');
    },
    refetchInterval: 12_000,
    refetchIntervalInBackground: true, // keep ringing even when another tab is in front
  });
}

export default function AdminLayout() {
  const { user } = useAuth();
  const overview = useOverview().data?.overview;
  const owner = user?.role === 'owner';
  useStayAwake(true, 'Your phone rings when an order or cash needs your approval. Log out to stop.');

  const sections: NavSection[] = [
    ...(owner
      ? [
          {
            title: 'Owner',
            links: [
              { to: '/owner/sales', label: 'Sales', icon: ChartColumn },
              { to: '/owner/payouts', label: 'Payouts', icon: HandCoins },
              { to: '/owner/staff', label: 'Staff', icon: ShieldCheck },
              { to: '/owner/admin-access', label: 'Admin access', icon: Building2 },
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
        { to: '/admin/orders', label: 'Orders', icon: ClipboardList, badge: overview && overview.approvals.length + overview.unassignedOrders },
        { to: '/admin/restaurants', label: 'Restaurants', icon: Store, badge: overview?.pendingRestaurants },
        { to: '/admin/riders', label: 'Riders', icon: Bike, badge: overview?.pendingRiders },
        { to: '/admin/handovers', label: 'Cash handovers', icon: Banknote, badge: overview?.handovers.length },
        { to: '/admin/customers', label: 'Customers', icon: Users },
        { to: '/admin/coupons', label: 'Coupons', icon: TicketPercent },
        { to: '/admin/reviews', label: 'Reviews', icon: MessageSquareText },
        ...(owner ? [] : [{ to: '/admin/admins', label: 'Admins', icon: ShieldCheck }]),
        { to: '/admin/account', label: 'Account', icon: UserRound },
      ],
    },
  ];

  return (
    <>
      <StaffAlert overview={overview} />
      <PanelLayout sections={sections} />
    </>
  );
}
