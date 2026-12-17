// Turning browser notifications on and off (meal-time suggestions and order
// updates). The phone apps use notifications scheduled on the phone instead
// (see mealAlertsNative.ts).
import { api } from '../api/client.ts';
import { APP_KIND, IS_IOS } from './platform.ts';

export type PushState = 'on' | 'off' | 'denied' | 'unsupported' | 'needs-home-screen';

/** The site opened from the Home Screen, like an app. */
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const supported = () => APP_KIND === null && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function registration() {
  return (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

export async function pushState(): Promise<PushState> {
  // iPhones allow notifications only for the site added to the Home Screen (iOS 16.4 and later).
  if (!supported()) return IS_IOS && !isStandalone() ? 'needs-home-screen' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

const toKey = (base64: string) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

/** Asks for permission and signs this browser up. Must be called from a tap. */
export async function enablePush(publicKey: string | null): Promise<PushState> {
  const state = await pushState();
  if (state === 'unsupported' || state === 'needs-home-screen' || state === 'denied') return state;
  if (!publicKey) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: toKey(publicKey),
    }));
  await api.post('/me/push', sub.toJSON());
  return 'on';
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.delete('/me/push', { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe();
}
