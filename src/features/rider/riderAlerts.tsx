// The rider's phone rings when an admin gives them an order, and again when the food is ready.
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import type { OrderDetail, RiderPing } from '../../../shared/types.ts';
import { IncomingOrder } from '../../components/ui/IncomingOrder.tsx';
import { t } from '../../lib/i18n.ts';
import { unlockSound } from '../../lib/sound.ts';
import { askToNotify, createWorkAlerts, type WorkAlert } from '../../lib/workAlerts.ts';

type Item = RiderPing & { ready: boolean };

const titleOf = ({ reason, order }: WorkAlert<Item>) =>
  reason === 'new' ? t('New order #{0} for you', order.orderNo) : t('Food is ready: order #{0}', order.orderNo);

const alerts = createWorkAlerts<Item>({
  storageKey: 'rider-alerts',
  seconds: 60,
  notice: (alert) => ({ title: titleOf(alert), body: t('Pick up at {0}.', alert.order.restaurantName) }),
});

/** Called with every location the phone sends, and with every refresh of the list. */
export const noticeOrders = (orders: RiderPing[]) =>
  alerts.update(orders.map((o) => ({ ...o, ready: o.status === 'ready' || o.status === 'picked_up' })));

export const toPings = (orders: OrderDetail[]): RiderPing[] =>
  orders.map((o) => ({ id: o.id, orderNo: o.orderNo, status: o.status, restaurantName: o.restaurant.name }));

/** Sits in the rider layout, so it rings on every tab. */
export function RiderAlert() {
  const alert = alerts.useAlert();
  const navigate = useNavigate();
  useEffect(() => {
    void askToNotify();
    const unlock = () => unlockSound();
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);
  if (!alert) return null;
  return (
    <IncomingOrder
      title={titleOf(alert)}
      action={t('Got it')}
      onAnswer={() => {
        alerts.dismiss();
        navigate('/rider');
      }}
    >
      <p>{t('Pick up at {0}.', alert.order.restaurantName)}</p>
    </IncomingOrder>
  );
}
