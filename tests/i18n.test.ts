// Every text on the customer, rider and restaurant screens exists in Hindi, Marathi and Telugu.
// When this fails after adding a text, add the same text to shared/i18n/hi.ts, mr.ts and te.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error plain script without types
import { screenTexts } from '../scripts/i18n-keys.mjs';
import { DICTIONARIES, translator } from '../shared/i18n/index.ts';
import { EXTRA_TEXTS } from '../shared/i18n/labels.ts';

/** Admin and owner screens stay in English, and so do messages only they or developers see. */
const ENGLISH_ONLY = new Set([
  'Admin accounts are created by an owner.',
  'Owner accounts are created by another owner.',
  'At least 8 characters. Ask them to change it.',
  'Password reset. Share the new password with them.',
  'Reset password for {0}',
  'Set password',
  'Temporary password',
  'Run orders, restaurants and riders',
  'Sales, payouts and settings',
  'Demo {0}',
  'Demo mode is on, so anyone who can open this site can use the demo accounts. Turn it off before real customers use the site.',
  'Log in with the demo account',
  'Shown only on your own computer while developing.',
]);

const texts: string[] = [...new Set<string>([...screenTexts(), ...EXTRA_TEXTS])].filter((text) => !ENGLISH_ONLY.has(text));
const slots = (text: string) => (text.match(/\{\d\}/g) ?? []).sort().join();

for (const [language, dictionary] of Object.entries(DICTIONARIES)) {
  test(`${language}: every text is translated`, () => {
    assert.deepEqual(
      texts.filter((text) => !dictionary[text]),
      [],
    );
  });
  test(`${language}: names and numbers keep their place`, () => {
    assert.deepEqual(
      Object.entries(dictionary).filter(([from, to]) => slots(from) !== slots(to)),
      [],
    );
  });
  test(`${language}: no old texts are left behind`, () => {
    const used = new Set(texts);
    assert.deepEqual(
      Object.keys(dictionary).filter((text) => !used.has(text)),
      [],
    );
  });
}

test('names of dishes and restaurants are never translated', () => {
  const hi = translator('hi');
  assert.ok(hi('{0} from {1}, {2}. {3}.', 'Paneer Tikka', 'Biryani House', '₹200', 'pure veg').includes('Biryani House'));
  assert.ok(hi.sentence('Biryani House is closed right now.').startsWith('Biryani House'));
  assert.equal(translator('en')('Send OTP'), 'Send OTP');
});
