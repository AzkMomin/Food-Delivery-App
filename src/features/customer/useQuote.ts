import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Quote } from '../../../shared/types.ts';
import { api, ApiError } from '../../api/client.ts';
import { useAuth } from '../../state/auth.tsx';
import { toLineInputs, useCart } from '../../state/cart.tsx';
import { useToast } from '../../state/toast.tsx';
import { t, tMessage } from '../../lib/i18n.ts';

/** The server's price for the current cart. Removes dishes that are no longer available. */
export function useQuote(addressId: number | null, usePoints = false) {
  const { cart, removeItems, setPrices } = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const body = cart && {
    restaurantId: cart.restaurant.id,
    lines: toLineInputs(cart),
    couponCode: cart.couponCode,
    addressId,
    usePoints,
  };
  const query = useQuery({
    queryKey: ['quote', body],
    queryFn: () => api.post<{ quote: Quote }>('/me/quote', body),
    enabled: Boolean(body) && user?.role === 'customer',
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
  });

  useEffect(() => {
    if (query.error instanceof ApiError && query.error.code === 'items_unavailable') {
      const { menuItemIds } = query.error.details as { menuItemIds: number[] };
      removeItems(menuItemIds);
      toast.info('Some dishes are no longer available, so we removed them.');
    }
  }, [query.error, removeItems, toast]);

  // The restaurant may have changed a price since the dish went into the cart.
  const lines = query.isPlaceholderData ? undefined : query.data?.quote.lines;
  useEffect(() => {
    if (lines) setPrices(lines.map((line) => line.unitPrice));
  }, [lines, setPrices]);

  return query;
}

/** Why this cart cannot be ordered yet, or null when it can. */
export function orderBlocker(quote: Quote | undefined, money: (n: number) => string): string | null {
  if (!quote) return null;
  if (!quote.acceptingOrders) return t('We are not taking orders right now. Please try again later.');
  if (!quote.restaurantOpen) return t('This restaurant is closed right now.');
  if (quote.subtotal < quote.minOrder) return t('Add {0} more to reach the minimum order.', money(quote.minOrder - quote.subtotal));
  if (quote.deliveryProblem) return tMessage(quote.deliveryProblem);
  if (quote.couponMessage) return t('{0} Remove the coupon to continue.', tMessage(quote.couponMessage));
  return null;
}
