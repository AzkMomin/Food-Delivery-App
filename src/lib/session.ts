// The phone apps keep their login token on the phone (the website uses a
// cookie that page scripts cannot read, so there is nothing to keep there).
import { APP_KIND } from './platform.ts';

const KEY = 'wahhzaika-session';
let token: string | null = null;

// Note: return the module, not the plugin itself. Capacitor plugins answer to any property,
// including "then", so awaiting one directly never finishes.
function preferences() {
  return import('@capacitor/preferences');
}

/** Reads the saved token once, before the app starts. */
export async function loadSession(): Promise<void> {
  if (!APP_KIND) return;
  try {
    const { Preferences } = await preferences();
    token = (await Preferences.get({ key: KEY })).value;
  } catch {
    token = null;
  }
}

export function sessionToken(): string | null {
  return token;
}

export async function saveSession(value: string | null): Promise<void> {
  if (!APP_KIND) return;
  token = value;
  try {
    const { Preferences } = await preferences();
    if (value) await Preferences.set({ key: KEY, value });
    else await Preferences.remove({ key: KEY });
  } catch {
    // Not saved: the person logs in again next time the app opens.
  }
}
