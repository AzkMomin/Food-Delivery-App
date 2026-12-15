import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { RestaurantSummary } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';

type Favorites = { restaurants: RestaurantSummary[] };
const KEY = ['favorites'];

/** The signed-in customer's saved restaurants, with instant add and remove. */
export function useFavorites() {
  const { user } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const enabled = user?.role === 'customer';

  const query = useQuery({ queryKey: KEY, queryFn: () => api.get<Favorites>('/me/favorites'), enabled, staleTime: 60_000 });
  const ids = useMemo(() => new Set(query.data?.restaurants.map((r) => r.id)), [query.data]);

  const toggle = useMutation({
    mutationFn: ({ restaurant, save }: { restaurant: RestaurantSummary; save: boolean }) =>
      save ? api.put(`/me/favorites/${restaurant.id}`, {}) : api.delete(`/me/favorites/${restaurant.id}`),
    onMutate: async ({ restaurant, save }) => {
      await client.cancelQueries({ queryKey: KEY });
      const previous = client.getQueryData<Favorites>(KEY);
      client.setQueryData<Favorites>(KEY, (data) => {
        const list = (data?.restaurants ?? []).filter((r) => r.id !== restaurant.id);
        return { restaurants: save ? [...list, restaurant] : list };
      });
      return { previous };
    },
    onError: (error, _variables, context) => {
      client.setQueryData(KEY, context?.previous);
      toast.error(errorMessage(error));
    },
    onSettled: () => void client.invalidateQueries({ queryKey: KEY }),
  });

  return {
    enabled,
    ids,
    toggle: (restaurant: RestaurantSummary) => toggle.mutate({ restaurant, save: !ids.has(restaurant.id) }),
  };
}
