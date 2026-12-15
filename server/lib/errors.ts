import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Throw this anywhere in the API; it becomes a clean JSON error response. */
export class HttpError extends Error {
  status: ContentfulStatusCode;
  code: string;
  details?: unknown;

  constructor(status: ContentfulStatusCode, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, 'bad_request', message, details);
export const unauthorized = () => new HttpError(401, 'unauthorized', 'Please sign in to continue.');
export const forbidden = (message = 'You do not have access to this.') => new HttpError(403, 'forbidden', message);
export const notFound = (what = 'Page') => new HttpError(404, 'not_found', `${what} not found.`);
export const conflict = (message: string, code = 'conflict', details?: unknown) => new HttpError(409, code, message, details);
export const tooManyRequests = (message = 'Too many attempts. Please wait a few minutes and try again.') =>
  new HttpError(429, 'too_many_requests', message);
