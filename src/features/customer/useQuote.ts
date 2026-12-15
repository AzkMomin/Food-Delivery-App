import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Quote } from '../../../shared/types.ts';
import { api, ApiError } from '../../api/client.ts';
import { useAuth } from '../../state/auth.tsx';
import { toLineInputs, useCart } from '../../state/cart.tsx';
import { useToast } from '../../state/toast.tsx';

/** The server's price for the current cart. Removes dishes that are no longer available. */
export function useQuote(addressId: number | null) {
  const { cart, removeItems } = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const body = cart && {
    restaurantId: cart.restaurant.id,
    lines: toLineInputs(cart),
    couponCode: cart.couponCode,
    addressId,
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

  return query;
}

/** Why this cart cannot be ordered yet, or null when it can. */
export function orderBlocker(quote: Quote | undefined, money: (n: number) => string): string | null {
  if (!quote) return null;
  if (!quote.acceptingOrders) return 'We are not taking orders right now. Please try again later.';
  if (!quote.restaurantOpen) return 'This restaurant is closed right now.';
  if (quote.subtotal < quote.minOrder) return `Add ${money(quote.minOrder - quote.subtotal)} more to reach the minimum order.`;
  if (quote.deliveryProblem) return quote.deliveryProblem;
  if (quote.couponMessage) return `${quote.couponMessage} Remove the coupon to continue.`;
  return null;
}
