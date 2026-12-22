// Meal-time food suggestions: what to eat now, picked from open restaurants and
// matched to what the customer said they like (veg or non-veg, spice, taste).
import { MEALS, TASTES, type Diet, type MealId, type SpiceLevel, type Taste } from '../../shared/constants.ts';
import { artKind } from '../../shared/foodKinds.ts';
import type { CustomerPreferences, MealSuggestion, SuggestedDish } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import { visibleTo } from './hiddenRestaurants.ts';
import type { PushMessage } from './push.ts';

type Meal = (typeof MEALS)[number];

/** The hour (0-23) in the store's time zone. */
export function localHour(date: Date, timeZone: string): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone,
    }).format(date),
  );
}

/** The date (YYYY-MM-DD) in the store's time zone. */
export function localDay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(date);
}

function inWindow(meal: Meal, hour: number): boolean {
  return meal.from < meal.to ? hour >= meal.from && hour < meal.to : hour >= meal.from || hour < meal.to;
}

/** The meal happening now, or the next one when it is between meals. */
export function mealAt(date: Date, timeZone: string): { meal: Meal; now: boolean } {
  const hour = localHour(date, timeZone);
  const current = MEALS.find((meal) => inWindow(meal, hour));
  if (current) return { meal: current, now: true };
  const next = MEALS.find((meal) => meal.id !== 'latenight' && meal.from > hour) ?? MEALS[0];
  return { meal: next, now: false };
}

export const mealById = (id: MealId): Meal => MEALS.find((meal) => meal.id === id)!;

// Words that make a dish right for a meal, or for a taste.
const MEAL_WORDS: Record<MealId, string[]> = {
  breakfast: [
    'idli',
    'dosa',
    'uttapam',
    'upma',
    'poha',
    'paratha',
    'vada',
    'sandwich',
    'chai',
    'tea',
    'coffee',
    'omelette',
    'egg',
    'toast',
    'misal',
    'puri',
    'sheera',
    'dhokla',
    'breakfast',
  ],
  lunch: [
    'thali',
    'meal',
    'biryani',
    'dal',
    'rice',
    'curry',
    'roti',
    'paneer',
    'chicken',
    'pulao',
    'rajma',
    'chole',
    'khichdi',
    'sabzi',
    'fish',
    'combo',
    'lunch',
  ],
  snacks: [
    'samosa',
    'chaat',
    'pav',
    'pakora',
    'pakoda',
    'bhaji',
    'momo',
    'roll',
    'frankie',
    'sandwich',
    'fries',
    'bhel',
    'pani puri',
    'tea',
    'chai',
    'coffee',
    'cutlet',
    'nugget',
    'snack',
    'kachori',
    'dabeli',
    'tikka',
  ],
  dinner: [
    'biryani',
    'curry',
    'butter',
    'naan',
    'roti',
    'paneer',
    'chicken',
    'mutton',
    'kebab',
    'kabab',
    'tikka',
    'noodles',
    'fried rice',
    'pizza',
    'thali',
    'dal',
    'korma',
    'tandoori',
  ],
  latenight: ['pizza', 'burger', 'shake', 'dessert', 'ice cream', 'maggi', 'noodles', 'roll', 'fries', 'brownie', 'cake', 'sandwich', 'momo'],
};

const TASTE_WORDS: Record<Taste, string[]> = {
  hot: [
    'spicy',
    'chilli',
    'chili',
    'mirchi',
    'kolhapuri',
    'schezwan',
    'szechuan',
    'peri peri',
    'teekha',
    'tikha',
    'pepper',
    'vindaloo',
    'laal maas',
    '65',
    'achari',
  ],
  medium: ['masala', 'tikka', 'curry', 'biryani', 'kadai', 'bhuna', 'tandoori'],
  mild: ['mild', 'plain', 'korma', 'malai', 'stew', 'khichdi', 'curd', 'dahi', 'idli', 'jeera rice'],
  tangy: ['chaat', 'pani puri', 'bhel', 'imli', 'tamarind', 'lemon', 'nimbu', 'achari', 'tangy', 'sev puri', 'dahi puri', 'chutney'],
  creamy: ['butter', 'makhani', 'malai', 'cream', 'korma', 'shahi', 'mughlai', 'rabri'],
  crispy: ['crispy', 'fried', 'pakora', 'pakoda', 'fries', 'samosa', 'dosa', 'vada', 'crunchy', 'cutlet', 'nugget'],
  cheesy: ['cheese', 'cheesy', 'pizza', 'burger', 'loaded', 'mozzarella'],
  sweet: [
    'sweet',
    'gulab',
    'jamun',
    'kheer',
    'halwa',
    'jalebi',
    'cake',
    'pastry',
    'brownie',
    'ice cream',
    'shake',
    'lassi',
    'rasmalai',
    'dessert',
    'mithai',
    'kulfi',
    'rabri',
    'falooda',
  ],
  healthy: ['salad', 'grilled', 'steamed', 'idli', 'soup', 'fruit', 'sprout', 'oats', 'millet', 'healthy', 'bowl', 'tofu', 'brown rice'],
};

const TASTE_REASON: Record<Taste, string> = {
  hot: 'Hot & spicy, the way you like it',
  medium: 'Just the right kick of spice',
  mild: 'Mild and comforting',
  tangy: 'Chatpata, just how you like it',
  creamy: 'Rich and creamy',
  crispy: 'Crispy and golden',
  cheesy: 'Loaded with cheese',
  sweet: 'For your sweet tooth',
  healthy: 'Light and wholesome',
};

const has = (text: string, words: string[]) => words.some((word) => text.includes(word));

export interface ItemRow {
  id: number;
  name: string;
  description: string;
  price: number;
  is_veg: boolean;
  is_bestseller: boolean;
  image_url: string;
  spice: SpiceLevel | '';
  category: string;
  restaurant_id: number;
  slug: string;
  restaurant_name: string;
  cuisines: string[];
  rating_avg: number;
}

function score(item: ItemRow, meal: Meal, prefs: CustomerPreferences | null): { points: number; reason: string } | null {
  const text = `${item.name} ${item.description} ${item.category} ${item.cuisines.join(' ')}`.toLowerCase();
  const diet: Diet[] = prefs?.diet ?? [];
  if (diet.length === 1 && diet[0] === 'veg' && !item.is_veg) return null;

  let points = item.rating_avg / 2 + (item.is_bestseller ? 2 : 0);
  let reason = '';
  if (has(text, MEAL_WORDS[meal.id])) {
    points += 6;
    reason = `Perfect for ${meal.label.toLowerCase()}`;
  }
  if (diet.length === 1 && diet[0] === 'nonveg' && !item.is_veg) points += 2;
  for (const taste of prefs?.tastes ?? []) {
    // A spice level set by the restaurant beats guessing from the dish's name.
    const spiceTaste = taste === 'hot' || taste === 'medium' || taste === 'mild';
    const match = spiceTaste && item.spice ? item.spice === taste : has(text, TASTE_WORDS[taste]);
    if (match) {
      points += 3;
      reason = TASTE_REASON[taste];
    }
  }
  // Someone who likes it mild should not get the hottest dishes.
  if (prefs?.tastes.includes('mild') && !prefs.tastes.includes('hot') && (item.spice === 'hot' || has(text, TASTE_WORDS.hot))) points -= 4;
  if (!reason) reason = item.is_bestseller ? `Bestseller at ${item.restaurant_name}` : 'Popular near you';
  return { points, reason };
}

export async function getPreferences(db: Queryable, userId: number): Promise<CustomerPreferences | null> {
  const [row] = await db.query<{
    diet: Diet[];
    tastes: Taste[];
    meal_alerts: MealId[];
  }>('SELECT diet, tastes, meal_alerts FROM customer_preferences WHERE user_id = $1', [userId]);
  return row ? { diet: row.diet, tastes: row.tastes, mealAlerts: row.meal_alerts } : null;
}

/** Every dish that can be ordered now. Load once and reuse when suggesting for many people. */
/** Dishes on sale now. With a customer, leaves out restaurants hidden from them. */
export async function loadDishes(db: Queryable, customerId = 0): Promise<ItemRow[]> {
  return db.query<ItemRow>(
    `SELECT i.id, i.name, i.description, i.price, i.is_veg, i.is_bestseller, i.image_url, i.spice, c.name AS category,
       r.id AS restaurant_id, r.slug, r.name AS restaurant_name, r.cuisines, r.rating_avg
     FROM menu_items i
     JOIN menu_categories c ON c.id = i.category_id
     JOIN restaurants r ON r.id = i.restaurant_id
     WHERE i.is_available AND r.status = 'active' AND r.is_open AND ${visibleTo('$1::int')}
     LIMIT 3000`,
    [customerId],
  );
}

/** Up to `limit` dishes for a meal, best match first, at most two per restaurant. */
export function suggestDishes(rows: ItemRow[], meal: Meal, prefs: CustomerPreferences | null, limit = 8): SuggestedDish[] {
  const ranked = rows
    .map((row) => ({ row, result: score(row, meal, prefs) }))
    .filter(
      (
        entry,
      ): entry is {
        row: ItemRow;
        result: { points: number; reason: string };
      } => entry.result !== null,
    )
    .sort((a, b) => b.result.points - a.result.points || a.row.price - b.row.price);

  const perRestaurant = new Map<number, number>();
  const picked: SuggestedDish[] = [];
  for (const { row, result } of ranked) {
    const count = perRestaurant.get(row.restaurant_id) ?? 0;
    if (count >= 2) continue;
    perRestaurant.set(row.restaurant_id, count + 1);
    picked.push({
      itemId: row.id,
      name: row.name,
      price: row.price,
      isVeg: row.is_veg,
      restaurantId: row.restaurant_id,
      restaurantSlug: row.slug,
      restaurantName: row.restaurant_name,
      imageUrl: row.image_url,
      artHints: [row.category, ...row.cuisines],
      reason: result.reason,
    });
    if (picked.length >= limit) break;
  }
  return picked;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';

/** What the home page shows: the meal, a heading and the dishes. */
export async function mealSuggestion(
  db: Queryable,
  options: {
    at: Date;
    timeZone: string;
    prefs: CustomerPreferences | null;
    name?: string;
    /** Leaves out restaurants hidden from this customer (ignored when `dishes` is given). */
    customerId?: number;
    meal?: MealId;
    dishes?: ItemRow[];
  },
): Promise<MealSuggestion> {
  const found = options.meal ? { meal: mealById(options.meal), now: true } : mealAt(options.at, options.timeZone);
  const { meal, now } = found;
  const dishes = suggestDishes(options.dishes ?? (await loadDishes(db, options.customerId)), meal, options.prefs);
  const who = options.name ? `, ${firstName(options.name)}` : '';
  const tastes = options.prefs?.tastes ?? [];
  const liked = TASTES.filter((t) => tastes.includes(t.id)).map((t) => t.label.toLowerCase());
  const subtitle = liked.length
    ? `Picked for you: ${liked.slice(0, 2).join(' and ')}${options.prefs?.diet.length === 1 ? (options.prefs.diet[0] === 'veg' ? ', pure veg' : ', non-veg') : ''}.`
    : 'Hot and fresh from kitchens near you.';
  return {
    meal: meal.id,
    now,
    title: now ? `${meal.label} time${who}! ${meal.emoji}` : `${meal.label} is coming up${who} ${meal.emoji}`,
    subtitle: now ? subtitle : 'Order early and beat the rush.',
    dishes,
  };
}

const NOTIFICATION_TITLES: Record<MealId, (name: string) => string> = {
  breakfast: (n) => `☕ Good morning${n}! Breakfast is ready to order`,
  lunch: (n) => `🍛 Lunch time${n}!`,
  snacks: (n) => `🥟 Chai-time cravings${n}?`,
  dinner: (n) => `🍽️ Dinner plans${n}?`,
  latenight: (n) => `🌙 Late-night hunger${n}?`,
};

const rupees = (paise: number) => `₹${Math.round(paise / 100)}`;

/** A meal-time notification built from a suggestion, or null when there is nothing to suggest. */
export function notificationFor(suggestion: MealSuggestion, name: string, day = 0): PushMessage | null {
  if (!suggestion.dishes.length) return null;
  // A different dish each day, from the best few.
  const dish = suggestion.dishes[day % Math.min(3, suggestion.dishes.length)]!;
  const other = suggestion.dishes.find((d) => d.itemId !== dish.itemId);
  const who = name ? `, ${firstName(name)}` : '';
  const kind = artKind(dish.name, ...dish.artHints);
  return {
    title: NOTIFICATION_TITLES[suggestion.meal](who),
    body: `${dish.name} from ${dish.restaurantName}, ${rupees(dish.price)}. ${dish.reason}.${other ? ` Or try ${other.name}.` : ''}`,
    url: `/r/${dish.restaurantSlug}?item=${dish.itemId}`,
    image: `/notify/${kind}.jpg`,
    tag: `meal-${suggestion.meal}`,
  };
}
