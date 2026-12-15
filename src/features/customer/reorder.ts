// "Order again": rebuild the cart from a past order using today's menu and prices.
import type { CartSelection, MenuItem, OrderDetail, RestaurantDetail } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import type { CartRestaurant, NewCartLine } from '../../state/cart.tsx';

function matchOptions(item: MenuItem, names: string[]): { selections: CartSelection[]; extra: number } | null {
  const picked = new Map<string, string[]>();
  let extra = 0;
  for (const name of names) {
    const group = item.optionGroups.find((g) => g.choices.some((c) => c.name === name && !picked.get(g.id)?.includes(c.id)));
    const choice = group?.choices.find((c) => c.name === name);
    if (!group || !choice) return null;
    picked.set(group.id, [...(picked.get(group.id) ?? []), choice.id]);
    extra += choice.price;
  }
  const valid = item.optionGroups.every((g) => {
    const count = picked.get(g.id)?.length ?? 0;
    return count >= g.min && count <= g.max;
  });
  return valid ? { selections: [...picked].map(([groupId, choiceIds]) => ({ groupId, choiceIds })), extra } : null;
}

export async function reorderLines(order: OrderDetail): Promise<{ restaurant: CartRestaurant; lines: NewCartLine[]; skipped: number }> {
  const { restaurant } = await api.get<{ restaurant: RestaurantDetail }>(`/restaurants/${encodeURIComponent(order.restaurant.slug)}`);
  const items = new Map(restaurant.categories.flatMap((c) => c.items).map((item) => [item.id, item]));
  const lines: NewCartLine[] = [];
  let skipped = 0;
  for (const past of order.items) {
    const item = past.menuItemId === null ? undefined : items.get(past.menuItemId);
    const options = item?.isAvailable ? matchOptions(item, past.options) : null;
    if (!item || !options) {
      skipped += 1;
      continue;
    }
    lines.push({
      menuItemId: item.id,
      name: item.name,
      isVeg: item.isVeg,
      unitPrice: item.price + options.extra,
      quantity: past.quantity,
      options: past.options,
      selections: options.selections,
    });
  }
  return { restaurant: { id: restaurant.id, slug: restaurant.slug, name: restaurant.name }, lines, skipped };
}
