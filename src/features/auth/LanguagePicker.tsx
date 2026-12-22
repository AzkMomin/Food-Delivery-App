// Choosing the language: big buttons for someone new, a small list at the top of the login page.
import { useMutation } from '@tanstack/react-query';
import { Check, Languages } from 'lucide-react';
import { LANGUAGES, type Language } from '../../../shared/constants.ts';
import { api, errorMessage } from '../../api/client.ts';
import { changeLanguage, currentLanguage, t } from '../../lib/i18n.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';

const PICKED_KEY = 'wahhzaika-language-picked';

/** The language was chosen on the login page in this tab. */
export function languageWasPicked(): boolean {
  try {
    return sessionStorage.getItem(PICKED_KEY) === '1';
  } catch {
    return false;
  }
}

export function LanguageMenu() {
  return (
    <label className="language-menu">
      <Languages size={18} aria-hidden="true" />
      <span className="sr-only">{t('Language')}</span>
      <select
        value={currentLanguage()}
        onChange={(e) => {
          try {
            sessionStorage.setItem(PICKED_KEY, '1');
          } catch {
            // Only means the account's own language wins after logging in.
          }
          changeLanguage(e.target.value as Language);
        }}
      >
        {LANGUAGES.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function LanguageChoices({ value, onPick }: { value: Language; onPick: (language: Language) => void }) {
  return (
    <div className="language-grid">
      {LANGUAGES.map((l) => (
        <button
          key={l.id}
          type="button"
          lang={l.id}
          className={`language-choice ${value === l.id ? 'chosen' : ''}`}
          aria-pressed={value === l.id}
          onClick={() => onPick(l.id)}
        >
          <strong>{l.label}</strong>
          {l.id !== 'en' && (
            <span lang="en" className="muted small">
              {l.english}
            </span>
          )}
          {value === l.id && <Check size={18} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}

/** On the account page. */
export function LanguageSetting() {
  const { user } = useAuth();
  const toast = useToast();
  const save = useMutation({
    mutationFn: (language: Language) => api.put<{ language: Language }>('/auth/language', { language }),
    onSuccess: ({ language }) => changeLanguage(language),
    onError: (error) => toast.error(errorMessage(error)),
  });
  if (!user) return null;
  return (
    <section className="panel stack">
      <h2>{t('Language')}</h2>
      <LanguageChoices value={save.variables ?? currentLanguage()} onPick={(language) => save.mutate(language)} />
      <p className="muted small">{t('Names of restaurants and dishes stay as the restaurant wrote them.')}</p>
    </section>
  );
}
