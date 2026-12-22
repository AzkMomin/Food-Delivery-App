// The light/dark switch in the top-right corner of every page.
import { Moon, Sun } from 'lucide-react';
import { setTheme, useTheme } from '../../state/theme.ts';
import { t } from '../../lib/i18n.ts';

export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={t('Switch to {0} mode', next)}
      title={t('Switch to {0} mode', next)}
      onClick={() => setTheme(next)}
    >
      {theme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
    </button>
  );
}
