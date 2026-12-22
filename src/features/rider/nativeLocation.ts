// The Rider app's location, through the phone's own location service. Unlike
// the website, it keeps working while the phone is locked: on Android a fixed
// notification shows while the rider is online, as Android requires.
// Loaded only inside the Rider app (see useRiderLocation).
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import { APP_HEADER } from '../../../shared/constants.ts';
import { API_ORIGIN } from '../../lib/platform.ts';
import { sessionToken } from '../../lib/session.ts';
import { t } from '../../lib/i18n.ts';

export const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

/** Android 13+ needs permission to show the "you are online" notification. */
export async function askNotificationPermission(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') await LocalNotifications.requestPermissions();
  } catch {
    // Without it Android still shares location, only the notification is hidden.
  }
}

/**
 * Sends the position with the phone's own networking: Android slows down
 * requests from a page in the background, but not these.
 */
export async function postLocation(position: { lat: number; lng: number }): Promise<void> {
  const token = sessionToken();
  const response = await CapacitorHttp.post({
    url: `${API_ORIGIN}/api/rider/location`,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'fetch',
      [APP_HEADER]: 'rider',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    data: position,
  });
  if (response.status >= 400) throw new Error(t('Location not saved ({0})', response.status));
}

export function openLocationSettings(): Promise<void> {
  return BackgroundGeolocation.openSettings();
}
