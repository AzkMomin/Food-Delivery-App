import type { Queryable } from '../db/types.ts';

export async function updateRestaurantRating(db: Queryable, restaurantId: number): Promise<void> {
  await db.query(
    `UPDATE restaurants SET rating_count = s.count, rating_avg = s.average
     FROM (SELECT COUNT(*)::int AS count, COALESCE(AVG(rating), 0)::float8 AS average
           FROM reviews WHERE restaurant_id = $1 AND NOT is_hidden) s
     WHERE restaurants.id = $1`,
    [restaurantId],
  );
}
