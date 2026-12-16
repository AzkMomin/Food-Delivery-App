// Where this code is running: the website, or one of the three phone apps.
// The phone apps are built from this same code with VITE_APP_KIND set
// (see scripts/build-app.mjs), and talk to the live server at VITE_API_ORIGIN.
import { APP_KINDS, APP_ROLES, type AppKind, type Role } from '../../shared/constants.ts';

const kind = import.meta.env.VITE_APP_KIND as string | undefined;

/** The phone app this is, or null on the website. */
export const APP_KIND: AppKind | null = APP_KINDS.includes(kind as AppKind) ? (kind as AppKind) : null;

/** The server's address. Empty on the website, which is served by the same server. */
export const API_ORIGIN = ((import.meta.env.VITE_API_ORIGIN as string | undefined) ?? '').replace(/\/+$/, '');

/** The people who use this app; on the website, everyone. */
export const ROLES_HERE: readonly Role[] | null = APP_KIND ? APP_ROLES[APP_KIND] : null;

/** Turns a server path such as /api/uploads/x.webp into a full address in the apps. */
export function mediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith('/') ? `${API_ORIGIN}${url}` : url;
}

/** A page of the website, opened in the phone's browser from the apps. */
export function websiteUrl(path: string): string {
  return `${API_ORIGIN}${path}`;
}
