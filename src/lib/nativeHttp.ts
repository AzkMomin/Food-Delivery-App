// Requests with the phone's own networking. Android slows down requests from a page in the
// background, but not these. Used only inside the phone apps (lazy import).
import { CapacitorHttp } from '@capacitor/core';
import { APP_HEADER } from '../../shared/constants.ts';
import { API_ORIGIN, APP_KIND } from './platform.ts';
import { sessionToken } from './session.ts';

export async function nativeRequest<T>(method: 'GET' | 'POST', path: string, data?: unknown): Promise<T> {
  const token = sessionToken();
  const response = await CapacitorHttp.request({
    method,
    url: `${API_ORIGIN}/api${path}`,
    headers: {
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      'X-Requested-With': 'fetch',
      [APP_HEADER]: APP_KIND ?? '',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data === undefined ? {} : { data }),
  });
  if (response.status >= 400) throw new Error(String(response.status));
  return (typeof response.data === 'string' ? JSON.parse(response.data) : response.data) as T;
}
