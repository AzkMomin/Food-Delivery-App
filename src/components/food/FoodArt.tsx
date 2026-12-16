// Original food drawings used when a restaurant or dish has no photo, so the app never
// shows broken images or borrowed pictures. The drawings are in foodDrawings.ts.
import { useId, useState } from 'react';
import { mediaUrl } from '../../lib/platform.ts';
import { BACKDROPS, COMMON_DEFS, DRAWINGS, type Kind } from './foodDrawings.ts';

const RULES: [Kind, RegExp][] = [
  ['biryani', /biryani|pulao/i],
  ['pizza', /pizza|margherita|farmhouse|pepper chicken/i],
  ['burger', /burger|fast food|sandwich|wrap|roll/i],
  ['dosa', /dosa|uttapam|south indian/i],
  ['idli', /idli|vada(?! pav)|upma/i],
  ['noodles', /noodle|fried rice|manchurian|schezwan|spring roll|chinese|wok/i],
  ['fries', /fries/i],
  ['bread', /naan|roti|paratha|bread|kulcha/i],
  ['dessert', /cake|pastry|brownie|cookie|phirni|jamun|cheesecake|dessert|sweet|bakery|truffle|velvet|ice cream|kheer|halwa/i],
  ['chai', /chai|tea\b|coffee(?!.*cold)/i],
  ['drink', /shake|juice|cooler|buttermilk|lassi|cold coffee|beverage|drink|detox|soda/i],
  ['salad', /salad|bowl|sprout|quinoa|healthy/i],
  ['kebab', /tikka(?! masala)|kebab|kabab|tandoori(?! roti)|seekh|grill|barbecue|bbq|sizzler/i],
  ['snack', /pav|chaat|puri|street|samosa|bhaji|pakora|chilli/i],
  ['thali', /thali|meal/i],
  ['curry', /dal|paneer|chicken|mutton|curry|masala|north indian|mughlai|seafood|fish/i],
];

export function artKind(...labels: string[]): Kind {
  for (const label of labels) {
    const rule = RULES.find(([, pattern]) => pattern.test(label));
    if (rule) return rule[0];
  }
  return 'thali';
}

/** Shows the uploaded photo, or a drawing picked from the name and cuisine. */
export function FoodArt({ src, name, hints = [], className = '' }: { src?: string; name: string; hints?: string[]; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const id = `fa${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (src && failed !== src) {
    // Uploaded photos live on the server; the phone apps need its full address.
    return <img className={`food-art ${className}`} src={mediaUrl(src)!} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} />;
  }
  const kind = artKind(name, ...hints);
  const [centre, edge] = BACKDROPS[kind];
  // The drawings are fixed strings from this codebase, never user text, so inserting them is safe.
  const markup =
    `<defs>${COMMON_DEFS}<radialGradient id="__ID__bg" cx="0.5" cy="0.42" r="0.78"><stop offset="0" stop-color="${centre}"/><stop offset="1" stop-color="${edge}"/></radialGradient></defs>` +
    `<rect width="160" height="120" fill="url(#__ID__bg)"/>${DRAWINGS[kind]}`;
  return (
    <svg
      className={`food-art ${className}`}
      viewBox="0 0 160 120"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: markup.replaceAll('__ID__', id) }}
    />
  );
}
