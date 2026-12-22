// Every translation at once, for the server (notifications and suggestions).
// The website loads only the one it needs: see src/lib/i18n.ts.
import type { Language } from '../constants.ts';
import hi from './hi.ts';
import mr from './mr.ts';
import te from './te.ts';
import { translate, translateSentence, type Dictionary, type TextValue } from './translate.ts';

export const DICTIONARIES: Record<Exclude<Language, 'en'>, Dictionary> = { hi, mr, te };

/** A translator for one language: tr('{0} from {1}', dish, restaurant). */
export function translator(language: Language = 'en') {
  const dictionary: Dictionary = language === 'en' ? {} : DICTIONARIES[language];
  const tr = (text: string, ...values: TextValue[]) => translate(dictionary, text, values);
  return Object.assign(tr, { sentence: (text: string) => (language === 'en' ? text : translateSentence(dictionary, text)) });
}
