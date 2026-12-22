// Restaurants an admin has hidden from one customer (Admin > Customers > Hide restaurants).
// Everything a customer can browse or order from must leave these out.
import type { Db, Queryable } from '../db/types.ts';

/**
 * SQL condition: restaurant `r` is not hidden from the customer in parameter `param`.
 * Pass 0 for visitors and staff, who see every live restaurant.
 */
export const visibleTo = (param: string, restaurant = 'r.id') =>
  `NOT EXISTS (SELECT 1 FROM hidden_restaurants h WHERE h.customer_id = ${param} AND h.restaurant_id = ${restaurant})`;

/** The customer whose hidden list applies to a request, or 0. */
export const viewerCustomerId = (user: { id: number; role: string } | null) => (user?.role === 'customer' ? user.id : 0);

export async function hiddenRestaurantIds(db: Queryable, customerId: number): Promise<number[]> {
  const rows = await db.query<{ restaurant_id: number }>('SELECT restaurant_id FROM hidden_restaurants WHERE customer_id = $1 ORDER BY restaurant_id', [
    customerId,
  ]);
  return rows.map((row) => row.restaurant_id);
}

/** Replaces the customer's hidden list. Ids that are not restaurants are ignored. */
export async function setHiddenRestaurants(db: Db, customerId: number, restaurantIds: number[], hiddenBy: number): Promise<number[]> {
  return db.transaction(async (tx) => {
    await tx.query('DELETE FROM hidden_restaurants WHERE customer_id = $1 AND restaurant_id <> ALL($2::int[])', [customerId, restaurantIds]);
    await tx.query(
      `INSERT INTO hidden_restaurants (customer_id, restaurant_id, hidden_by)
       SELECT $1, id, $3 FROM restaurants WHERE id = ANY($2::int[]) ON CONFLICT DO NOTHING`,
      [customerId, restaurantIds, hiddenBy],
    );
    return hiddenRestaurantIds(tx, customerId);
  });
}
