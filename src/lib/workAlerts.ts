// Ringing for new work, for riders and restaurants. Each order rings once for each reason
// (new, ready), and what has already rung is remembered, also after the app was closed.
import { Capacitor } from '@capacitor/core';
import { useSyncExternalStore } from 'react';
import { startRing, stopRing } from './sound.ts';
import { readStored, writeStored } from './storage.ts';

export interface WorkAlert<T> {
  reason: 'new' | 'ready';
  order: T;
}

interface Item {
  id: number;
  /** The food is ready (riders). */
  ready?: boolean;
}

export function createWorkAlerts<T extends Item>(options: {
  storageKey: string;
  /** How long to ring if nobody taps. */
  seconds: number;
  /** The phone notification shown when the app is not on screen. */
  notice: (alert: WorkAlert<T>) => { title: string; body: string };
  soundOn?: () => boolean;
}) {
  let current: WorkAlert<T> | null = null;
  let latest: T[] = [];
  const listeners = new Set<() => void>();
  const show = (alert: WorkAlert<T> | null) => {
    current = alert;
    listeners.forEach((listener) => listener());
  };
  const stop = () => {
    stopRing();
    show(null);
  };

  /** Tell it which orders need attention now. Rings for the ones it has not seen. */
  const update = (items: T[]) => {
    latest = items;
    const seen = readStored<Record<string, 'new' | 'ready'>>(options.storageKey, {});
    const next: typeof seen = {};
    let alert: WorkAlert<T> | null = null;
    for (const item of items) {
      const before = seen[item.id];
      if (!before) alert ??= { reason: 'new', order: item };
      else if (before === 'new' && item.ready) alert ??= { reason: 'ready', order: item };
      next[item.id] = item.ready || before === 'ready' ? 'ready' : 'new';
    }
    // An order that waits its turn behind another alert must not be marked as seen yet.
    if (alert)
      for (const item of items)
        if (item.id !== alert.order.id) {
          const before = seen[item.id];
          if (before) next[item.id] = before;
          else delete next[item.id];
        }
    // One alert at a time: the next order rings after this one is answered.
    if (alert && current && items.some((i) => i.id === current!.order.id)) return;
    writeStored(options.storageKey, next);
    if (alert) {
      show(alert);
      if (options.soundOn?.() ?? true) startRing(options.seconds);
      if (document.visibilityState === 'hidden') void notifyPhone(alert.order.id, options.notice(alert));
    } else if (current && !items.some((i) => i.id === current!.order.id)) {
      stop(); // cancelled, given to someone else, or already handled
    }
  };

  return {
    update,
    /** "Got it". Then the next order rings, if one is waiting. */
    dismiss() {
      stop();
      update(latest);
    },
    useAlert: () =>
      useSyncExternalStore(
        (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        () => current,
      ),
  };
}

/** Asks once for permission to show notifications, inside the phone apps. */
export async function askToNotify(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if ((await LocalNotifications.checkPermissions()).display === 'prompt') await LocalNotifications.requestPermissions();
    await makeChannel();
  } catch {
    // Without it the app still rings while it is open.
  }
}

const CHANNEL = 'new-work';

async function makeChannel() {
  if (Capacitor.getPlatform() !== 'android') return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  // order_ring.wav is in each app's res/raw folder. Importance 5 shows it on top of other apps.
  await LocalNotifications.createChannel({ id: CHANNEL, name: 'New orders', importance: 5, visibility: 1, sound: 'order_ring.wav', vibration: true });
}

/** A phone notification that rings and vibrates, for when the app is not on screen. */
async function notifyPhone(orderId: number, notice: { title: string; body: string }) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await makeChannel();
    await LocalNotifications.schedule({
      notifications: [{ id: 7000 + (orderId % 1000), ...notice, channelId: CHANNEL, sound: 'order_ring.wav', autoCancel: true }],
    });
  } catch {
    // Notifications not allowed: the ring plays in the app.
  }
}
