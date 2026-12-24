// The only place prices are calculated. The website never decides what an order costs.
import { z } from 'zod';
import { LIMITS } from '../../shared/constants.ts';
import { percentOf } from '../../shared/money.ts';
import type { Bill, CartLineInput, DeliveryAddress, OrderLine, Settings } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import { conflict, notFound } from '../lib/errors.ts';
import { distanceBetween } from '../lib/geo.ts';
import { zId } from '../lib/validate.ts';
import { applyCoupon } from './coupons.ts';
import { pointsBalance } from './rewards.ts';
import { visibleTo } from './hiddenRestaurants.ts';
import type { MenuItemRow } from './menu.ts';
import type { RestaurantRow } from './restaurants.ts';
import { outsideServiceArea } from './settings.ts';

export const cartLinesSchema = z
  .array(
    z.object({
      menuItemId: zId,
      quantity: z.number().int().min(1).max(LIMITS.maxQuantityPerLine),
      selections: z
        .array(z.object({ groupId: z.string().max(40), choiceIds: z.array(z.string().max(40)).max(20) }))
        .max(8)
        .default([]),
    }),
  )
  .min(1, 'Your cart is empty')
  .max(LIMITS.maxLinesPerOrder, 'Too many items in one order');

export interface PricedCart {
  restaurant: RestaurantRow;
  lines: OrderLine[];
  bill: Bill;
  couponCode: string | null;
  couponMessage: string | null;
  pointsBalance: number;
  pointsUsable: number;
}

/** Returns the chosen option names and their extra price, or null if the choice is not allowed. */
function priceSelections(item: MenuItemRow, selections: CartLineInput['selections']) {
  const known = new Set(item.option_groups.map((g) => g.id));
  if (selections.some((s) => !known.has(s.groupId))) return null;

  let extra = 0;
  const names: string[] = [];
  for (const group of item.option_groups) {
    const ids = [...new Set(selections.filter((s) => s.groupId === group.id).flatMap((s) => s.choiceIds))];
    if (ids.length < group.min || ids.length > group.max) return null;
    for (const id of ids) {
      const choice = group.choices.find((c) => c.id === id);
      if (!choice) return null;
      extra += choice.price;
      names.push(choice.name);
    }
  }
  return { extra, names };
}

export async function priceCart(
  db: Queryable,
  input: {
    restaurantId: number;
    lines: CartLineInput[];
    couponCode?: string | null;
    customerId: number;
    settings: Settings;
    lockCoupon?: boolean;
    usePoints?: boolean;
  },
): Promise<PricedCart> {
  const [restaurant] = await db.query<RestaurantRow>(`SELECT r.* FROM restaurants r WHERE r.id = $1 AND r.status = 'active' AND ${visibleTo('$2')}`, [
    input.restaurantId,
    input.customerId,
  ]);
  if (!restaurant) throw notFound('Restaurant');

  const items = await db.query<MenuItemRow>('SELECT * FROM menu_items WHERE restaurant_id = $1 AND id = ANY($2::int[])', [
    restaurant.id,
    input.lines.map((line) => line.menuItemId),
  ]);
  const byId = new Map(items.map((item) => [item.id, item]));

  const unavailable: number[] = [];
  const lines: OrderLine[] = [];
  for (const line of input.lines) {
    const item = byId.get(line.menuItemId);
    const options = item?.is_available ? priceSelections(item, line.selections) : null;
    if (!item || !options) {
      unavailable.push(line.menuItemId);
      continue;
    }
    const unitPrice = item.price + options.extra;
    lines.push({
      menuItemId: item.id,
      name: item.name,
      isVeg: item.is_veg,
      unitPrice,
      quantity: line.quantity,
      options: options.names,
      lineTotal: unitPrice * line.quantity,
    });
  }
  if (unavailable.length) {
    throw conflict('Some items in your cart are no longer available. We have removed them.', 'items_unavailable', { menuItemIds: unavailable });
  }

  const { settings } = input;
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);

  let couponCode: string | null = null;
  let couponMessage: string | null = null;
  let discount = 0;
  if (input.couponCode) {
    const result = await applyCoupon(db, input.couponCode, {
      subtotal,
      restaurantId: restaurant.id,
      customerId: input.customerId,
      lock: input.lockCoupon,
    });
    ({ code: couponCode, message: couponMessage, discount } = result);
  }

  // Points pay for food only, never for fees or tax. One point is ₹1.
  const balance = await pointsBalance(db, input.customerId);
  const pointsUsable = Math.max(0, Math.min(balance, Math.floor((subtotal - discount) / 100)));
  const pointsUsed = input.usePoints ? pointsUsable : 0;
  discount += pointsUsed * 100;

  const freeDelivery = settings.freeDeliveryAbove > 0 && subtotal >= settings.freeDeliveryAbove;
  const deliveryFee = freeDelivery ? 0 : settings.deliveryFee;
  const platformFee = settings.platformFee;
  const tax = percentOf(subtotal - discount, settings.taxPercent) + percentOf(deliveryFee + platformFee, settings.feeTaxPercent);
  const total = subtotal - discount + deliveryFee + platformFee + tax;

  return {
    restaurant,
    lines,
    bill: { subtotal, discount, deliveryFee, platformFee, tax, total, pointsUsed },
    couponCode,
    couponMessage,
    pointsBalance: balance,
    pointsUsable,
  };
}

// Spelling variants of the same city, so "Bengaluru" and "Bangalore" match.
const CITY_ALIASES: Record<string, string> = {
  bengaluru: 'bangalore',
  bombay: 'mumbai',
  gurugram: 'gurgaon',
  calcutta: 'kolkata',
  madras: 'chennai',
  poona: 'pune',
  newdelhi: 'delhi',
};

const cityKey = (city: string) => {
  const key = city.toLowerCase().replace(/[^a-z]/g, '');
  return CITY_ALIASES[key] ?? key;
};

/** Returns why we cannot deliver to this address, or null when we can. */
export function deliveryProblem(settings: Settings, restaurant: RestaurantRow, address: DeliveryAddress): string | null {
  const outside = outsideServiceArea(settings, address, 'This address');
  if (outside) return outside;
  if (settings.serviceablePincodes.length && !settings.serviceablePincodes.includes(address.pincode)) {
    return `Sorry, we do not deliver to PIN code ${address.pincode} yet.`;
  }
  const distance = distanceBetween(restaurant, address);
  if (distance !== null) {
    if (settings.maxDeliveryKm > 0 && distance > settings.maxDeliveryKm) {
      return `${restaurant.name} is ${distance} km away. We deliver up to ${settings.maxDeliveryKm} km.`;
    }
  } else if (restaurant.city && cityKey(restaurant.city) !== cityKey(address.city)) {
    return `${restaurant.name} delivers only within ${restaurant.city}.`;
  }
  return null;
}
