// Android Partner app: a fixed notification keeps the app running in the background, so it can
// ring for a new order (restaurants), an approval or a cash request (admins and owners).
import { Capacitor } from '@capacitor/core';
import { useEffect } from 'react';
import { t } from './i18n.ts';
import { askToNotify } from './workAlerts.ts';

export function useStayAwake(taking: boolean, body: string) {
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
          body,
          smallIcon: 'ic_orders',
          silent: true,
          notificationChannelId: channel,
        });
      } catch {
        // Not allowed on this phone: it still rings while the app is open.
      }
    })();
    return () => void service.then((s) => s.stopForegroundService()).catch(() => undefined);
  }, [taking, body]);
}

/** Android holds back a page's own requests in the background, but not the phone's. */
export const inBackground = () => Capacitor.isNativePlatform() && document.visibilityState === 'hidden';
