// Dates, times and distances as people read them.
import { currentLanguage, t } from './i18n.ts';

// Months in the chosen language, always with the digits 0-9.
const locale = currentLanguage() === 'en' ? 'en-IN' : `${currentLanguage()}-IN-u-nu-latn`;

const dateTime = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dateOnly = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
const timeOnly = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
const shortDay = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDate = (iso: string) => dateOnly.format(new Date(iso));
export const formatTime = (iso: string) => timeOnly.format(new Date(iso));
/** For report days such as "2026-01-31". */
export const formatDay = (day: string) => shortDay.format(new Date(`${day}T00:00:00Z`));

export function minutesSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
}

export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = minutesSince(iso, now);
  if (minutes < 1) return t('just now');
  if (minutes < 60) return t('{0} min ago', minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('{0} hr ago', hours);
  return formatDate(iso);
}

export const formatDistance = (km: number | null) =>
  km === null ? '' : km < 1 ? `${Math.round(km * 1000)} m` : t('{0} km', Math.round(km * 10) / 10);

/** "1 order", "3 orders". Other languages: the words are PLURAL_WORDS in shared/i18n/labels.ts. */
export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${t(count === 1 ? one : many)}`;

/** How long between two moments, as people say it: "45 sec", "9 min", "1 hr 5 min". */
export function duration(fromIso: string, toIso: string): string {
  const seconds = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 1000));
  if (seconds < 60) return t('{0} sec', seconds);
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('{0} min', minutes);
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? t('{0} hr {1} min', hours, minutes % 60) : t('{0} hr', hours);
}

/** "Updated 2 min ago", or "just now", for live locations (seconds count here). */
export function freshness(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 20) return t('just now');
  if (seconds < 60) return t('{0} sec ago', seconds);
  return timeAgo(iso, now);
}
