// A friend's code from an invite link (/?ref=ABC234), kept until the person signs up.
import { API_ORIGIN } from './platform.ts';
import { readStored, writeStored } from './storage.ts';

const KEY = 'friend-code';

/** Runs once when the app opens. */
export function rememberFriendCode() {
  const code = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase();
  if (code && /^[A-Z0-9]{4,12}$/.test(code)) writeStored(KEY, code);
}
export const savedFriendCode = () => readStored<string>(KEY, '');
export const clearFriendCode = () => writeStored(KEY, null);

export const inviteLink = (code: string) => `${API_ORIGIN || window.location.origin}/?ref=${code}`;
