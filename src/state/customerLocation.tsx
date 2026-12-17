// The customer's location while they use the app: shows restaurants that deliver to
// them and is needed to place an order. Asked only after the customer taps a button
// ("Allow while using the app"), never in the background.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { readStored, writeStored } from '../lib/storage.ts';

export type LocationStatus = 'checking' | 'prompt' | 'on' | 'denied' | 'unavailable';

interface CustomerLocation {
  status: LocationStatus;
  position: { lat: number; lng: number; at: number } | null;
  /** Asks for the location (shows the phone's permission prompt the first time). */
  ask: () => Promise<boolean>;
}

const Context = createContext<CustomerLocation | null>(null);
const ALLOWED_KEY = 'wahhzaika-location-allowed';
/** How often to refresh the position while the page is open. */
const REFRESH_MS = 2 * 60_000;

export function CustomerLocationProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LocationStatus>('checking');
  const [position, setPosition] = useState<CustomerLocation['position']>(null);
  const busy = useRef<Promise<boolean> | null>(null);

  const locate = useCallback((): Promise<boolean> => {
    if (busy.current) return busy.current;
    if (!navigator.geolocation) {
      setStatus('unavailable');
      return Promise.resolve(false);
    }
    busy.current = new Promise<boolean>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          setPosition({
            lat: round(p.coords.latitude),
            lng: round(p.coords.longitude),
            at: Date.now(),
          });
          setStatus('on');
          writeStored(ALLOWED_KEY, true);
          resolve(true);
        },
        (error) => {
          if (error.code === error.PERMISSION_DENIED) {
            setStatus('denied');
            writeStored(ALLOWED_KEY, null);
          } else {
            setStatus((s) => (s === 'on' ? 'on' : 'unavailable'));
          }
          resolve(false);
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
      );
    }).finally(() => {
      busy.current = null;
    });
    return busy.current;
  }, []);

  // On start: use the location quietly if it was allowed before; otherwise wait for a tap.
  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      let state: PermissionState | null = null;
      try {
        state = (await navigator.permissions?.query({ name: 'geolocation' }))?.state ?? null;
      } catch {
        state = null;
      }
      if (cancelled) return;
      if (state === 'granted' || (state === null && readStored(ALLOWED_KEY, false))) void locate();
      else setStatus(state === 'denied' ? 'denied' : 'prompt');
    };
    void start();
    return () => {
      cancelled = true;
    };
  }, [locate]);

  // Keep it fresh while the customer uses the app.
  useEffect(() => {
    if (status !== 'on') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void locate();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [status, locate]);

  const value = useMemo(() => ({ status, position, ask: locate }), [status, position, locate]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useCustomerLocation(): CustomerLocation {
  const value = useContext(Context);
  if (!value) throw new Error('useCustomerLocation must be used inside CustomerLocationProvider');
  return value;
}

const round = (value: number) => Math.round(value * 1e6) / 1e6;
