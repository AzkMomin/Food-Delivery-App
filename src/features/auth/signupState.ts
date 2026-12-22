// Someone new, between the OTP and the finished account. Kept in this browser tab only.
import type { PhoneRole } from '../../../shared/constants.ts';

export interface Signup {
  role: PhoneRole;
  phone: string;
  /** Proves to the server that the OTP was right. */
  ticket: string;
  step: 'language' | 'details';
  at: number;
}

const KEY = 'wahhzaika-signup';
const VALID_MS = 55 * 60_000; // a little less than the server's 60 minutes

export function savedSignup(role: PhoneRole): Signup | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Signup | null;
    return saved && saved.role === role && Date.now() - saved.at < VALID_MS ? saved : null;
  } catch {
    return null;
  }
}

export function saveSignup(signup: Signup) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(signup));
  } catch {
    // Works until the page reloads.
  }
}

export function clearSignup() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing saved.
  }
}
