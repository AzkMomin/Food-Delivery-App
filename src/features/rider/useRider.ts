import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RiderStatus } from '../../../shared/constants.ts';
import type { RiderProfile } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { round } from '../../lib/geo.ts';
import { useToast } from '../../state/toast.tsx';

export const RIDER_KEY = ['rider-me'];

export function useRiderProfile(enabled = true) {
  return useQuery({ queryKey: RIDER_KEY, queryFn: () => api.get<{ profile: RiderProfile }>('/rider/me'), enabled });
}

type Position = { lat: number; lng: number };

/** Online, break or offline. Going online sends the rider's position with it. */
export function useSetRiderStatus(position: () => Position | null) {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (status: RiderStatus) =>
      api.patch<{ profile: RiderProfile }>('/rider/status', { status, ...(status === 'online' ? (position() ?? {}) : {}) }),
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

const SEND_EVERY_MS = 20_000;
const RECHECK_EVERY_MS = 30_000;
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
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const send = useCallback((force = false) => {
    if (!onlineRef.current || !last.current) return;
    if (!force && Date.now() - lastSentAt.current < SEND_EVERY_MS) return;
    lastSentAt.current = Date.now();
    api.post('/rider/location', last.current).catch(() => {
      lastSentAt.current = 0; // try again with the next position
    });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (!('geolocation' in navigator) || !window.isSecureContext) {
      setState('unsupported');
      return;
    }
    let stopped = false;
    const onPosition = ({ coords }: GeolocationPosition) => {
      if (stopped) return;
      last.current = { lat: round(coords.latitude), lng: round(coords.longitude) };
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
    const timer = window.setInterval(() => navigator.geolocation.getCurrentPosition(onPosition, onError, { ...options, maximumAge: 20_000 }), RECHECK_EVERY_MS);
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
  };
}
