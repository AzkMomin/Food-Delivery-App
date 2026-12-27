// The single place where the website and the phone apps talk to the server.
import { APP_HEADER } from '../../shared/constants.ts';
import { API_ORIGIN, APP_KIND, IS_IOS } from '../lib/platform.ts';
import { tMessage } from '../lib/i18n.ts';
import { saveSession, sessionToken } from '../lib/session.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Messages for individual form fields, keyed by field name. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return {};
  const result: Record<string, string> = {};
  for (const item of error.details as { field?: string; message?: string }[]) {
    if (item?.field && item.message) result[item.field] ??= tMessage(item.message);
  }
  return result;
}

export function errorMessage(error: unknown): string {
  return tMessage(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Raw file upload instead of JSON. */
  file?: Blob;
  signal?: AbortSignal;
}

/** Who is asking: the same on every request. */
function identify(): Record<string, string> {
  // The server refuses changes that lack this header (protects against forged requests).
  const headers: Record<string, string> = { 'X-Requested-With': 'fetch' };
  // iPhone riders use the website; this tells the server (iPads look like Macs otherwise).
  if (IS_IOS && !APP_KIND) headers['X-Client-OS'] = 'ios';
  // The phone apps say which app they are and sign in with a token instead of a cookie.
  if (APP_KIND) {
    headers[APP_HEADER] = APP_KIND;
    const token = sessionToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function request<T>(path: string, { method, body, file, signal }: Options = {}): Promise<T> {
  const headers = identify();
  let payload: BodyInit | undefined;
  if (file) {
    headers['Content-Type'] = file.type || 'application/octet-stream';
    payload = file;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/api${path}`, {
      method: method ?? (payload === undefined ? 'GET' : 'POST'),
      headers,
      body: payload,
      credentials: APP_KIND ? 'omit' : 'same-origin',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, 'network', 'No connection. Check your internet and try again.');
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : null;
  if (!response.ok || data === null) {
    if (APP_KIND && response.status === 401) await saveSession(null);
    throw new ApiError(
      response.status,
      data?.error?.code ?? 'server_error',
      data?.error?.message ?? 'The server is not responding correctly. Please try again in a moment.',
      data?.error?.details,
    );
  }
  // Logging in, signing up and changing the password hand the apps a new token.
  if (APP_KIND && typeof (data as { token?: unknown }).token === 'string') await saveSession((data as { token: string }).token);
  return data as T;
}

/** A private picture, fetched with the login. */
export async function requestBlob(path: string): Promise<Blob> {
  const response = await fetch(`${API_ORIGIN}/api${path}`, { headers: identify(), credentials: APP_KIND ? 'omit' : 'same-origin' }).catch(() => null);
  if (!response) throw new ApiError(0, 'network', 'No connection. Check your internet and try again.');
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error?.code ?? 'server_error', data?.error?.message ?? 'Something went wrong. Please try again.');
  }
  return response.blob();
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T = { ok: true }>(path: string, body: unknown = {}) => request<T>(path, { method: 'POST', body }),
  put: <T = { ok: true }>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body }),
  patch: <T = { ok: true }>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T = { ok: true }>(path: string, body?: unknown) => request<T>(path, { method: 'DELETE', body }),
};
