import { useQuery } from '@tanstack/react-query';
import type { CustomerPreferences } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { useAuth } from '../../state/auth.tsx';

/** What the signed-in customer said they like (null until they answer). */
export function usePreferences() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['preferences', user?.id],
    queryFn: () => api.get<{ preferences: CustomerPreferences | null }>('/me/preferences'),
    enabled: user?.role === 'customer',
    staleTime: 5 * 60_000,
  });
}
