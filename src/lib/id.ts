/** A random id. Works on plain http too, where crypto.randomUUID is not available. */
import { readStored, writeStored } from './storage.ts';

const DEVICE_KEY = 'wahhzaika-device';

/** Stays the same on this browser or phone, so an owner has to approve it only once. */
export function deviceId(): string {
  const saved = readStored<string>(DEVICE_KEY, '');
  if (saved.length >= 32) return saved;
  const made = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  writeStored(DEVICE_KEY, made);
  return made;
}

export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
