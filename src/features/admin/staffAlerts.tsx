// The admin's or owner's phone or computer rings when an order needs approval, or a rider
// hands over cash, on every admin and owner page.
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import type { AdminOverview } from '../../../shared/types.ts';
import { IncomingOrder } from '../../components/ui/IncomingOrder.tsx';
import { plural } from '../../lib/format.ts';
import { unlockSound } from '../../lib/sound.ts';
import { createWorkAlerts } from '../../lib/workAlerts.ts';
import { useMoney } from '../../state/config.tsx';

interface Item {
  /** Orders have their own number; cash requests use the negative of theirs, so the two never mix. */
  id: number;
  title: string;
  orderNo?: string;
  restaurantName?: string;
  itemCount?: number;
  amount?: number;
  link: string;
}

const alerts = createWorkAlerts<Item>({
  storageKey: 'staff-alerts',
  seconds: 60,
  notice: ({ order }) => ({ title: order.title, body: 'Open the app to approve it.' }),
});

export function StaffAlert({ overview }: { overview: AdminOverview | undefined }) {
  const alert = alerts.useAlert();
  const navigate = useNavigate();
  const money = useMoney();
  useEffect(() => {
    if (!overview) return;
    alerts.update([
      ...overview.approvals.map((o) => ({ ...o, title: `New order #${o.orderNo}`, link: `/admin/orders/${o.id}` })),
      ...overview.handovers.map((h) => ({ id: -h.id, amount: h.amount, title: `${h.riderName} is handing over cash`, link: '/admin/handovers' })),
    ]);
  }, [overview]);
  // Browsers allow sound only after the first tap on the page.
  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);
  if (!alert) return null;
  const { order: item } = alert;
  return (
    <IncomingOrder
      title={item.title}
      action={item.amount === undefined ? 'See the order' : 'See the request'}
      onAnswer={() => {
        alerts.dismiss();
        navigate(item.link);
      }}
    >
      <p>
        {item.amount === undefined
          ? `${item.restaurantName}, ${plural(item.itemCount ?? 0, 'item')}. It waits for your approval.`
          : `${money(item.amount)}. Count it, then approve the request.`}
      </p>
    </IncomingOrder>
  );
}
