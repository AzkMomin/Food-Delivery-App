// The cart lives in the browser until the order is placed. It holds one
// restaurant at a time. Prices here are for display; the server recalculates.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LIMITS } from '../../shared/constants.ts';
import type { CartLineInput, CartSelection } from '../../shared/types.ts';
import { readStored, writeStored } from '../lib/storage.ts';

export interface CartLine {
  key: string;
  menuItemId: number;
  name: string;
  isVeg: boolean;
  unitPrice: number;
  options: string[];
  selections: CartSelection[];
  quantity: number;
}

export interface CartRestaurant {
  id: number;
  slug: string;
  name: string;
}

export interface Cart {
  restaurant: CartRestaurant;
  lines: CartLine[];
  couponCode: string | null;
  instructions: string;
}

export type NewCartLine = Omit<CartLine, 'key'>;

interface CartApi {
  cart: Cart | null;
  count: number;
  subtotal: number;
  /** Returns false when the cart already holds another restaurant's food (and replace is not set). */
  add: (restaurant: CartRestaurant, line: NewCartLine, options?: { replace?: boolean }) => boolean;
  /** Throws away the current cart and starts one with these lines. */
  replace: (restaurant: CartRestaurant, lines: NewCartLine[]) => void;
  setQuantity: (key: string, quantity: number) => void;
  removeItems: (menuItemIds: number[]) => void;
  /** Today's price of each line, in order, from the server. */
  setPrices: (unitPrices: number[]) => void;
  setCoupon: (code: string | null) => void;
  setInstructions: (text: string) => void;
  clear: () => void;
}

const STORAGE_KEY = 'cart.v1';

export function lineKey(menuItemId: number, selections: CartSelection[]): string {
  const parts = selections
    .filter((s) => s.choiceIds.length)
    .map((s) => `${s.groupId}=${[...s.choiceIds].sort().join('+')}`)
    .sort();
  return [menuItemId, ...parts].join('|');
}

export function toLineInputs(cart: Cart): CartLineInput[] {
  return cart.lines.map((line) => ({ menuItemId: line.menuItemId, quantity: line.quantity, selections: line.selections }));
}

/** Ignores saved data from an older version or a damaged value. */
function loadCart(): Cart | null {
  const value = readStored<Cart | null>(STORAGE_KEY, null);
  const valid =
    value &&
    typeof value.restaurant?.id === 'number' &&
    typeof value.restaurant.slug === 'string' &&
    Array.isArray(value.lines) &&
    value.lines.length > 0 &&
    value.lines.every((l) => typeof l.menuItemId === 'number' && l.quantity > 0 && typeof l.unitPrice === 'number' && Array.isArray(l.options) && Array.isArray(l.selections));
  return valid ? value : null;
}

const CartContext = createContext<CartApi | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart | null>(loadCart);

  useEffect(() => {
    writeStored(STORAGE_KEY, cart);
  }, [cart]);

  // Keep several open tabs in step.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setCart(loadCart());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const add = useCallback<CartApi['add']>(
    (restaurant, line, options) => {
      if (cart && cart.restaurant.id !== restaurant.id && !options?.replace) return false;
      const key = lineKey(line.menuItemId, line.selections);
      setCart((current) => {
        const base: Cart =
          current && current.restaurant.id === restaurant.id ? current : { restaurant, lines: [], couponCode: null, instructions: '' };
        const existing = base.lines.find((l) => l.key === key);
        const lines = existing
          ? base.lines.map((l) =>
              l.key === key ? { ...l, ...line, key, quantity: Math.min(LIMITS.maxQuantityPerLine, l.quantity + line.quantity) } : l,
            )
          : [...base.lines, { ...line, key }];
        return { ...base, restaurant, lines };
      });
      return true;
    },
    [cart],
  );

  const replace = useCallback((restaurant: CartRestaurant, lines: NewCartLine[]) => {
    const merged = new Map<string, CartLine>();
    for (const line of lines) {
      const key = lineKey(line.menuItemId, line.selections);
      const quantity = Math.min(LIMITS.maxQuantityPerLine, (merged.get(key)?.quantity ?? 0) + line.quantity);
      merged.set(key, { ...line, key, quantity });
    }
    setCart(merged.size ? { restaurant, lines: [...merged.values()], couponCode: null, instructions: '' } : null);
  }, []);

  const setQuantity = useCallback((key: string, quantity: number) => {
    setCart((current) => {
      if (!current) return current;
      const lines = current.lines
        .map((l) => (l.key === key ? { ...l, quantity: Math.min(LIMITS.maxQuantityPerLine, quantity) } : l))
        .filter((l) => l.quantity > 0);
      return lines.length ? { ...current, lines } : null;
    });
  }, []);

  const removeItems = useCallback((menuItemIds: number[]) => {
    setCart((current) => {
      if (!current) return current;
      const lines = current.lines.filter((l) => !menuItemIds.includes(l.menuItemId));
      return lines.length ? { ...current, lines } : null;
    });
  }, []);

  const setPrices = useCallback((unitPrices: number[]) => {
    setCart((current) => {
      if (!current || current.lines.length !== unitPrices.length || current.lines.every((l, i) => l.unitPrice === unitPrices[i])) return current;
      return { ...current, lines: current.lines.map((l, i) => ({ ...l, unitPrice: unitPrices[i]! })) };
    });
  }, []);

  const setCoupon = useCallback((couponCode: string | null) => setCart((c) => (c ? { ...c, couponCode } : c)), []);
  const setInstructions = useCallback((instructions: string) => setCart((c) => (c ? { ...c, instructions } : c)), []);
  const clear = useCallback(() => setCart(null), []);

  const value = useMemo<CartApi>(
    () => ({
      cart,
      count: cart?.lines.reduce((sum, l) => sum + l.quantity, 0) ?? 0,
      subtotal: cart?.lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0) ?? 0,
      add,
      replace,
      setQuantity,
      removeItems,
      setPrices,
      setCoupon,
      setInstructions,
      clear,
    }),
    [cart, add, replace, setQuantity, removeItems, setPrices, setCoupon, setInstructions, clear],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart needs CartProvider');
  return value;
}
