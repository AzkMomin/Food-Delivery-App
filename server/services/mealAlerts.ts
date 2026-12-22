// Sends meal-time suggestions as notifications. Runs at the meal alert times (see
// netlify/functions/meal-alerts.mts); does something only at a meal's alert hour.
import { DEFAULT_MEAL_ALERTS, MEALS, type Diet, type Language, type MealId, type Taste } from '../../shared/constants.ts';
import type { Db } from '../db/types.ts';
import type { AppEnv } from '../env.ts';
import { hiddenRestaurantIds } from './hiddenRestaurants.ts';
import { sendPush } from './push.ts';
import { getSettings } from './settings.ts';
import { loadDishes, localDay, localHour, mealSuggestion, notificationFor } from './suggestions.ts';

export async function sendMealAlerts(db: Db, env: AppEnv, now: Date): Promise<{ meal: MealId | null; people: number; sent: number }> {
  if (!env.push) return { meal: null, people: 0, sent: 0 };
  const settings = await getSettings(db);
  const meal = MEALS.find((m) => m.alertHour === localHour(now, settings.timezone));
  if (!meal) return { meal: null, people: 0, sent: 0 };
  const day = localDay(now, settings.timezone);

  // Customers who want this meal's suggestion, have a browser that allows
  // notifications, and have not had this meal's notification today.
  const people = await db.query<{
    id: number;
    name: string;
    language: Language;
    diet: Diet[] | null;
    tastes: Taste[] | null;
    meal_alerts: MealId[] | null;
  }>(
    `SELECT u.id, u.name, u.language, p.diet, p.tastes, p.meal_alerts
     FROM users u LEFT JOIN customer_preferences p ON p.user_id = u.id
     WHERE u.role = 'customer' AND u.status = 'active'
       AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u.id)
       AND $1 = ANY(COALESCE(p.meal_alerts, $3::text[]))
       AND NOT EXISTS (SELECT 1 FROM meal_notifications n WHERE n.user_id = u.id AND n.day = $2::date AND n.meal = $1)
     ORDER BY u.id LIMIT 500`,
    [meal.id, day, DEFAULT_MEAL_ALERTS],
  );
  const dishes = await loadDishes(db);
  const dayNumber = Math.floor(now.getTime() / 86_400_000);
  let sent = 0;
  for (const person of people) {
    const prefs = person.diet
      ? {
          diet: person.diet,
          tastes: person.tastes ?? [],
          mealAlerts: person.meal_alerts ?? [],
        }
      : null;
    const hidden = new Set(await hiddenRestaurantIds(db, person.id));
    const suggestion = await mealSuggestion(db, {
      at: now,
      timeZone: settings.timezone,
      prefs,
      name: person.name,
      language: person.language,
      meal: meal.id,
      dishes: hidden.size ? dishes.filter((dish) => !hidden.has(dish.restaurant_id)) : dishes,
    });
    const message = notificationFor(suggestion, person.name, dayNumber, person.language);
    if (!message) continue;
    // Claim the slot first, so two runs never send the same notification twice.
    const [claimed] = await db.query(
      'INSERT INTO meal_notifications (user_id, day, meal) VALUES ($1, $2::date, $3) ON CONFLICT DO NOTHING RETURNING user_id',
      [person.id, day, meal.id],
    );
    if (claimed) sent += await sendPush(db, env, person.id, message);
  }
  return { meal: meal.id, people: people.length, sent };
}
