// The restaurant's phone or computer rings when a customer places an order, on every page of
// the restaurant screens. In the Android app it also rings when the app is in the background:
// a fixed notification ("Taking orders") keeps it running while the restaurant is open.
import { Capacitor } from '@capacitor/core';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router';
import type { OrderDetail, OrderListItem, Page } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { IncomingOrder } from '../../components/ui/IncomingOrder.tsx';
import { plural } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { playChime, stopRing, unlockSound } from '../../lib/sound.ts';
import { readStored, writeStored } from '../../lib/storage.ts';
import { askToNotify, createWorkAlerts } from '../../lib/workAlerts.ts';
import { useAuth } from '../../state/auth.tsx';
import { usePartnerRestaurant } from './usePartnerRestaurant.ts';

export type Board = Page<OrderListItem> & { details: OrderDetail[] };

const SOUND_KEY = 'partner.sound';
const soundListeners = new Set<() => void>();
const soundOn = () => readStored(SOUND_KEY, true);
export const useSoundOn = () =>
  useSyncExternalStore((listener) => {
    soundListeners.add(listener);
    return () => soundListeners.delete(listener);
  }, soundOn);
export function toggleSound() {
  const next = !soundOn();
  writeStored(SOUND_KEY, next);
  soundListeners.forEach((listener) => listener());
  if (next) {
    unlockSound();
    setTimeout(playChime, 100);
  } else stopRing();
}

const alerts = createWorkAlerts<OrderDetail>({
  storageKey: 'partner-alerts',
  seconds: 180,
  soundOn,
  notice: ({ order }) => ({ title: t('New order #{0}', order.orderNo), body: t('Open the app to accept it.') }),
});

/** The live orders, shared by the Orders page and the alert. */
export function usePartnerBoard(enabled = true) {
  return useQuery({
    queryKey: ['partner-orders', 'active'],
    queryFn: async () => {
      const path = '/partner/orders?scope=active';
      // Android holds back a page's own requests in the background, but not these.
      if (Capacitor.isNativePlatform() && document.visibilityState === 'hidden') {
        return (await import('../../lib/nativeHttp.ts')).nativeRequest<Board>('GET', path);
      }
      return api.get<Board>(path);
    },
    enabled,
    refetchInterval: 10_000,
    refetchIntervalInBackground: true, // keep ringing even when another tab is in front
  });
}

/** Android app: keeps running in the background while the restaurant is open for orders. */
function useStayAwake(taking: boolean) {
  useEffect(() => {
    if (!taking || Capacitor.getPlatform() !== 'android') return;
    const service = import('@capawesome-team/capacitor-android-foreground-service').then((m) => m.ForegroundService);
    const channel = 'taking-orders';
    void (async () => {
      try {
        const s = await service;
        await askToNotify();
        await s.createNotificationChannel({ id: channel, name: 'Taking orders', importance: 2 });
        await s.startForegroundService({
          id: 6001,
          title: t('Taking orders'),
          body: t('Your phone rings when a new order comes. Close the restaurant to stop.'),
          smallIcon: 'ic_orders',
          silent: true,
          notificationChannelId: channel,
        });
      } catch {
        // Not allowed on this phone: it still rings while the app is open.
      }
    })();
    return () => void service.then((s) => s.stopForegroundService()).catch(() => undefined);
  }, [taking]);
}

/** Sits in the restaurant layout, so it rings on every page. */
export function PartnerAlert() {
  const { user } = useAuth();
  const active = user?.status === 'active';
  const board = usePartnerBoard(active);
  const restaurant = usePartnerRestaurant();
  const alert = alerts.useAlert();
  const navigate = useNavigate();
  useStayAwake(active && Boolean(restaurant.data?.restaurant.isOpen));

  useEffect(() => {
    if (board.data) alerts.update(board.data.details.filter((o) => o.status === 'placed'));
  }, [board.data]);
  // Browsers allow sound only after the first tap on the page.
  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  if (!alert) return null;
  const { order } = alert;
  return (
    <IncomingOrder
      title={t('New order #{0}', order.orderNo)}
      action={t('See the order')}
      onAnswer={() => {
        alerts.dismiss();
        navigate('/partner');
      }}
    >
      <p>
        {order.customer.name},{' '}
        {plural(
          order.items.reduce((n, i) => n + i.quantity, 0),
          'item',
        )}
      </p>
    </IncomingOrder>
  );
}
