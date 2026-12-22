// The language of the customer, rider and restaurant screens.
//   t('Order #{0}', id)   shows the text in the chosen language
// Translations are in shared/i18n. Changing the language reloads the page once.
import { LANGUAGE_IDS, type Language } from '../../shared/constants.ts';
import { translate, translateSentence, type Dictionary, type TextValue } from '../../shared/i18n/translate.ts';
import { readStored, writeStored } from './storage.ts';

const KEY = 'wahhzaika-language';
const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ default: Dictionary }>> = {
  hi: () => import('../../shared/i18n/hi.ts'),
  mr: () => import('../../shared/i18n/mr.ts'),
  te: () => import('../../shared/i18n/te.ts'),
};

let language: Language = 'en';
let dictionary: Dictionary = {};

export const currentLanguage = () => language;

/** Runs before anything is drawn (main.tsx). */
export async function loadLanguage(): Promise<void> {
  const saved = readStored<string>(KEY, 'en');
  if (saved === 'en' || !LANGUAGE_IDS.includes(saved as Language)) return;
  try {
    dictionary = (await LOADERS[saved as Exclude<Language, 'en'>]()).default;
    language = saved as Language;
    document.documentElement.lang = language;
  } catch {
    // Offline or an old version: carry on in English.
  }
}

/** Saves the language and reloads, so every screen changes together. */
export function changeLanguage(next: Language) {
  if (next === readStored<string>(KEY, 'en')) return;
  writeStored(KEY, next);
  if (readStored<string>(KEY, 'en') === next) window.location.reload();
}

export const t = (text: string, ...values: TextValue[]) => translate(dictionary, text, values);

/** For messages that arrive complete from the server. */
export const tMessage = (text: string) => (language === 'en' ? text : translateSentence(dictionary, text));
