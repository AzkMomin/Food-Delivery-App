import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { RiderProfile } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { round } from '../../lib/geo.ts';
import { useToast } from '../../state/toast.tsx';

export const RIDER_KEY = ['rider-me'];

export function useRiderProfile(enabled = true) {
  return useQuery({ queryKey: RIDER_KEY, queryFn: () => api.get<{ profile: RiderProfile }>('/rider/me'), enabled });
}

export function useGoOnline() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (isOnline: boolean) => api.patch<{ profile: RiderProfile }>('/rider/status', { isOnline }),
    onSuccess: (data) => {
      client.setQueryData(RIDER_KEY, data);
      void client.invalidateQueries({ queryKey: ['rider-jobs'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
}

export type LocationState = 'off' | 'waiting' | 'sharing' | 'blocked';

/** Sends the rider's position while they are online, at most every 15 seconds. */
export function useLocationSharing(active: boolean): LocationState {
  const [state, setState] = useState<LocationState>('off');

  useEffect(() => {
    if (!active) {
      setState('off');
      return;
    }
    if (!navigator.geolocation) {
      setState('blocked');
      return;
    }
    setState('waiting');
    let lastSent = 0;
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setState('sharing');
        if (Date.now() - lastSent < 15_000) return;
        lastSent = Date.now();
        api.post('/rider/location', { lat: round(coords.latitude), lng: round(coords.longitude) }).catch(() => {
          lastSent = 0; // try again with the next position
        });
      },
      (error) => setState(error.code === error.PERMISSION_DENIED ? 'blocked' : 'waiting'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [active]);

  return state;
}
