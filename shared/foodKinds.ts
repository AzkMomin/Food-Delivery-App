// Which kind of dish a name describes. Picks the drawing shown when a dish or
// restaurant has no photo, and the picture in meal-time notifications.

export const FOOD_KINDS = [
  'biryani',
  'pizza',
  'burger',
  'dosa',
  'idli',
  'noodles',
  'thali',
  'curry',
  'salad',
  'dessert',
  'drink',
  'chai',
  'snack',
  'fries',
  'bread',
  'kebab',
] as const;
export type FoodKind = (typeof FOOD_KINDS)[number];

const RULES: [FoodKind, RegExp][] = [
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

/** The first label that matches a rule decides; a thali when nothing matches. */
export function artKind(...labels: string[]): FoodKind {
  for (const label of labels) {
    const rule = RULES.find(([, pattern]) => pattern.test(label));
    if (rule) return rule[0];
  }
  return 'thali';
}
