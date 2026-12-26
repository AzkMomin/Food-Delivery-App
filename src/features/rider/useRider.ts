import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RiderStatus } from '../../../shared/constants.ts';
import type { RiderPing, RiderProfile } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { round } from '../../lib/geo.ts';
import { APP_KIND } from '../../lib/platform.ts';
import { useToast } from '../../state/toast.tsx';
import { t } from '../../lib/i18n.ts';
import { noticeOrders } from './riderAlerts.tsx';

export const RIDER_KEY = ['rider-me'];

export function useRiderProfile(enabled = true) {
  return useQuery({ queryKey: RIDER_KEY, queryFn: () => api.get<{ profile: RiderProfile }>('/rider/me'), enabled });
}

export type Position = { lat: number; lng: number; heading?: number; speedKmh?: number };

/** Direction and speed are kept only while really moving; a phone standing still points anywhere. */
function toPosition(lat: number, lng: number, heading: number | null | undefined, metresPerSecond: number | null | undefined): Position {
  const speedKmh = metresPerSecond != null && metresPerSecond >= 0 ? Math.min(300, Math.round(metresPerSecond * 3.6)) : undefined;
  const moving = speedKmh !== undefined && speedKmh >= 4 && heading != null && heading >= 0 && heading <= 360;
  return { lat: round(lat), lng: round(lng), ...(speedKmh === undefined ? {} : { speedKmh }), ...(moving ? { heading: Math.round(heading) } : {}) };
}

const at = (p: Position | null) => (p ? { lat: p.lat, lng: p.lng } : {});

/** Online, break or offline. Going online sends the rider's position with it. */
export function useSetRiderStatus(position: () => Position | null) {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (status: RiderStatus) =>
      api.patch<{ profile: RiderProfile }>('/rider/status', { status, ...(status === 'online' ? at(position()) : {}) }),
    onSuccess: (data) => {
      client.setQueryData(RIDER_KEY, data);
      void client.invalidateQueries({ queryKey: ['rider-jobs'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
}

/**
 * checking: asking the phone for a position. on: location works.
 * denied: the browser blocks location for this site.
 * unavailable: allowed, but the phone's location (GPS) is off or has no fix.
 * unsupported: this browser cannot share location at all.
 */
export type LocationState = 'checking' | 'on' | 'denied' | 'unavailable' | 'unsupported';

/** Inside the installed Rider app (not the website): use the phone's background location. */
const NATIVE = APP_KIND === 'rider' && (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true;
const native = () => import('./nativeLocation.ts');

const SEND_EVERY_MS = 10_000;
const RECHECK_EVERY_MS = 20_000;
/** A short gap in GPS (a lift, a tunnel) does not lock the app straight away. */
const GRACE_MS = 90_000;

/**
 * Watches the rider's location for as long as the rider app is open. The rider
 * app only works while this is "on". The position is sent to the server while
 * the rider is online, so customers can follow their food and the server can
 * check the rider is really sharing it.
 */
export function useRiderLocation(online: boolean, enabled = true) {
  const [state, setState] = useState<LocationState>('checking');
  const [attempt, setAttempt] = useState(0);
  const last = useRef<Position | null>(null);
  const lastFixAt = useRef(0);
  const lastSentAt = useRef(0);
  const lastOrders = useRef<string | null>(null);
  const client = useQueryClient();
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const send = useCallback(
    (force = false) => {
      if (!onlineRef.current || !last.current) return;
      if (!force && Date.now() - lastSentAt.current < SEND_EVERY_MS) return;
      lastSentAt.current = Date.now();
      const sent = NATIVE ? native().then((m) => m.postLocation(last.current!)) : api.post<{ orders?: RiderPing[] }>('/rider/location', last.current);
      sent
        .then(({ orders = [] }) => {
          // The answer lists this rider's orders: ring for a new or ready one, and refresh the screen if something changed.
          noticeOrders(orders);
          const now = orders.map((o) => `${o.id}:${o.status}`).join();
          if (lastOrders.current !== null && lastOrders.current !== now) void client.invalidateQueries({ queryKey: ['rider-active'] });
          lastOrders.current = now;
        })
        .catch(() => {
          lastSentAt.current = 0; // try again with the next position
        });
    },
    [client],
  );

  // Inside the Rider app: the phone's location service, which keeps running
  // while the phone is locked as long as the rider is online.
  useEffect(() => {
    if (!enabled || !NATIVE) return;
    let stopped = false;
    let watcherId: string | null = null;
    const started = Date.now();
    void (async () => {
      const m = await native();
      if (online) await m.askNotificationPermission();
      const id = await m.BackgroundGeolocation.addWatcher(
        {
          ...(online
            ? { backgroundTitle: t('Wahh! Zaika Rider is online'), backgroundMessage: t('Sharing your location for deliveries. Go offline to stop.') }
            : {}),
          requestPermissions: true,
          stale: false,
          distanceFilter: 0,
        },
        (location, error) => {
          if (stopped) return;
          if (error) {
            if (error.code === 'NOT_AUTHORIZED') setState('denied');
            return;
          }
          if (!location) return;
          last.current = toPosition(location.latitude, location.longitude, location.bearing, location.speed);
          lastFixAt.current = Date.now();
          setState('on');
          send();
        },
      );
      if (stopped) void m.BackgroundGeolocation.removeWatcher({ id });
      else watcherId = id;
    })();
    // No position for a while means the phone's location (GPS) is off.
    const timer = window.setInterval(() => {
      const since = Math.max(lastFixAt.current, started);
      if (Date.now() - since > GRACE_MS) setState((s) => (s === 'on' || s === 'checking' ? 'unavailable' : s));
      else send(); // a phone standing still still counts as sharing
    }, 15_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      if (watcherId) void native().then((m) => m.BackgroundGeolocation.removeWatcher({ id: watcherId! }));
    };
  }, [attempt, enabled, online, send]);

  // On the website: the browser's location, while the page is open.
  useEffect(() => {
    if (!enabled || NATIVE) return;
    if (!('geolocation' in navigator) || !window.isSecureContext) {
      setState('unsupported');
      return;
    }
    let stopped = false;
    const onPosition = ({ coords }: GeolocationPosition) => {
      if (stopped) return;
      last.current = toPosition(coords.latitude, coords.longitude, coords.heading, coords.speed);
      lastFixAt.current = Date.now();
      setState('on');
      send();
    };
    const onError = (error: GeolocationPositionError) => {
      if (stopped) return;
      if (error.code === error.PERMISSION_DENIED) setState('denied');
      else if (Date.now() - lastFixAt.current > GRACE_MS) setState('unavailable');
    };
    const options = { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 };
    const watch = navigator.geolocation.watchPosition(onPosition, onError, options);
    // A phone standing still sends no new positions, and switching GPS off is
    // not always reported, so ask again regularly.
    const timer = window.setInterval(
      () => navigator.geolocation.getCurrentPosition(onPosition, onError, { ...options, maximumAge: 20_000 }),
      RECHECK_EVERY_MS,
    );
    // When the rider allows location in the browser settings, carry on at once.
    let permission: PermissionStatus | null = null;
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((status) => {
        if (stopped) return;
        permission = status;
        if (status.state === 'denied') setState('denied');
        status.onchange = () => setAttempt((n) => n + 1);
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(timer);
      if (permission) permission.onchange = null;
    };
  }, [attempt, enabled, send]);

  // Going online shares the latest position straight away.
  useEffect(() => {
    if (online) send(true);
  }, [online, send]);

  return {
    state,
    position: () => last.current,
    retry: () => {
      setState('checking');
      setAttempt((n) => n + 1);
    },
    /** Inside the app: opens the phone's settings for this app, to allow location. */
    openSettings: NATIVE ? () => void native().then((m) => m.openLocationSettings()) : null,
  };
}
