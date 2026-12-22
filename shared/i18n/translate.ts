// Turns English text into another language. The English text itself is the key, so the
// code stays readable and anything not translated yet simply shows in English.
// Names of restaurants and dishes are never translated.
export type Dictionary = Readonly<Record<string, string>>;
export type TextValue = string | number | null | undefined | false;

/** Puts values into a sentence: fill('{0} of {1}', 2, 5) is "2 of 5". */
export const fill = (template: string, values: readonly TextValue[]) =>
  values.length ? template.replace(/\{(\d)\}/g, (_, n: string) => String(values[Number(n)] || (values[Number(n)] === 0 ? 0 : ''))) : template;

export const translate = (dictionary: Dictionary, text: string, values: readonly TextValue[] = []) => fill(dictionary[text] ?? text, values);

/** The only values inside a server sentence that are words, not names: "{0} is required". */
export const SENTENCE_WORDS = [
  'This address',
  'This pin',
  'This restaurant',
  'Restaurant name',
  'Restaurant address',
  'Address',
  'City',
  'Cuisine',
  'Label',
  'Flat / house and building',
  'Category name',
  'Item name',
  'Option group name',
  'Choice name',
];

const patterns = new WeakMap<Dictionary, { regex: RegExp; to: string }[]>();

/** For finished sentences from the server ("Order #12 is cancelled"): finds the sentence they were made from. */
export function translateSentence(dictionary: Dictionary, text: string): string {
  if (dictionary[text]) return dictionary[text];
  let list = patterns.get(dictionary);
  if (!list) {
    list = Object.entries(dictionary)
      .filter(([from]) => /\{\d\}/.test(from) && from.replace(/\{\d\}/g, '').replace(/[^A-Za-z]/g, '').length >= 6)
      // The longest fixed wording first, so the closest sentence wins.
      .sort(([a], [b]) => b.replace(/\{\d\}/g, '').length - a.replace(/\{\d\}/g, '').length)
      .map(([from, to]) => ({
        regex: new RegExp(
          `^${from
            .split(/\{\d\}/)
            .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('(.+?)')}$`,
        ),
        to: to.replace(/\{(\d)\}/g, (_, n: string) => `{${((from.match(/\{\d\}/g) ?? []) as string[]).indexOf(`{${n}}`)}}`),
      }));
    patterns.set(dictionary, list);
  }
  for (const { regex, to } of list) {
    const match = regex.exec(text);
    if (match)
      return fill(
        to,
        match.slice(1).map((value) => (SENTENCE_WORDS.includes(value) ? (dictionary[value] ?? value) : value)),
      );
  }
  return text;
}
