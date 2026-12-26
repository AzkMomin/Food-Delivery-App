// The Rider app's location, through the phone's own location service. Unlike
// the website, it keeps working while the phone is locked: on Android a fixed
// notification shows while the rider is online, as Android requires.
// Loaded only inside the Rider app (see useRiderLocation).
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import type { RiderPing } from '../../../shared/types.ts';
import type { Position } from './useRider.ts';
import { nativeRequest } from '../../lib/nativeHttp.ts';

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
export const postLocation = (position: Position) => nativeRequest<{ orders?: RiderPing[] }>('POST', '/rider/location', position);

export function openLocationSettings(): Promise<void> {
  return BackgroundGeolocation.openSettings();
}
