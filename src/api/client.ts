// The single place where the website talks to the server.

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
    if (item?.field && item.message) result[item.field] ??= item.message;
  }
  return result;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Raw file upload instead of JSON. */
  file?: Blob;
  signal?: AbortSignal;
}

export async function request<T>(path: string, { method, body, file, signal }: Options = {}): Promise<T> {
  // The server refuses changes that lack this header (protects against forged requests).
  const headers: Record<string, string> = { 'X-Requested-With': 'fetch' };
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
    response = await fetch(`/api${path}`, {
      method: method ?? (payload === undefined ? 'GET' : 'POST'),
      headers,
      body: payload,
      credentials: 'same-origin',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, 'network', 'No connection. Check your internet and try again.');
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : null;
  if (!response.ok || data === null) {
    throw new ApiError(
      response.status,
      data?.error?.code ?? 'server_error',
      data?.error?.message ?? 'The server is not responding correctly. Please try again in a moment.',
      data?.error?.details,
    );
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T = { ok: true }>(path: string, body: unknown = {}) => request<T>(path, { method: 'POST', body }),
  put: <T = { ok: true }>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body }),
  patch: <T = { ok: true }>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T = { ok: true }>(path: string) => request<T>(path, { method: 'DELETE' }),
};
