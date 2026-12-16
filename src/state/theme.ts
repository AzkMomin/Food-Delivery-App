// Light or dark mode. Starts from the device setting, then remembers the
// person's choice on this device. public/theme-init.js applies it on load.
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const KEY = 'wahhzaika-theme';
const BAR_COLOURS: Record<Theme, string> = { light: '#c9301f', dark: '#1f1916' };
const listeners = new Set<() => void>();

function current(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOURS[theme]);
  listeners.forEach((listener) => listener());
}

function saved(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

// Follow the device when it switches, unless the person has picked a mode here.
const media = window.matchMedia?.('(prefers-color-scheme: dark)');
media?.addEventListener?.('change', (event) => {
  if (!saved()) apply(event.matches ? 'dark' : 'light');
});
apply(current());

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage can be blocked: the choice then lasts until the page closes.
  }
  apply(theme);
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    current,
    () => 'light',
  );
}
