// Meal-time suggestions in the Android and iPhone apps: the app asks the server
// for the next week's suggestions and schedules them on the phone, so they
// arrive at 12:30 and the other meal times even when the app is closed.
import { Capacitor } from '@capacitor/core';
import { api } from '../api/client.ts';
import { APP_KIND } from './platform.ts';

/** Ids 5000-5099 belong to meal-time notifications. */
const FIRST_ID = 5000;
const native = () => APP_KIND === 'customer' && Capacitor.isNativePlatform();

export async function nativeAlertsAllowed(): Promise<boolean> {
  if (!native()) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return (await LocalNotifications.checkPermissions()).display === 'granted';
}

/** Asks for permission (from a tap) and schedules the week. */
export async function enableNativeAlerts(): Promise<boolean> {
  if (!native()) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const permission = await LocalNotifications.requestPermissions();
  if (permission.display !== 'granted') return false;
  await scheduleNativeAlerts();
  return true;
}

/** Replaces the scheduled suggestions with fresh ones. Safe to call on every app start. */
export async function scheduleNativeAlerts(): Promise<void> {
  if (!(await nativeAlertsAllowed())) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const { plan } = await api.get<{
    plan: { at: string; title: string; body: string; url: string }[];
  }>('/me/meal-alerts/plan');
  const pending = await LocalNotifications.getPending();
  const ours = pending.notifications.filter((n) => n.id >= FIRST_ID && n.id < FIRST_ID + 100);
  if (ours.length)
    await LocalNotifications.cancel({
      notifications: ours.map((n) => ({ id: n.id })),
    });
  if (!plan.length) return;
  await LocalNotifications.schedule({
    notifications: plan.slice(0, 100).map((item, index) => ({
      id: FIRST_ID + index,
      title: item.title,
      body: item.body,
      largeBody: item.body,
      schedule: { at: new Date(item.at), allowWhileIdle: true },
      extra: { url: item.url },
    })),
  });
}

/** Opens the suggested restaurant when a meal-time notification is tapped. */
export async function onNativeAlertTap(open: (url: string) => void): Promise<() => void> {
  if (!native()) return () => {};
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const handle = await LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
    const url = (action.notification.extra as { url?: string } | undefined)?.url;
    if (url) open(url);
  });
  return () => void handle.remove();
}
