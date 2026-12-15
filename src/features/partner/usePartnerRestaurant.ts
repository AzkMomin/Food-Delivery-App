import { useQuery } from '@tanstack/react-query';
import type { ManagedRestaurant } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';

export interface PartnerRestaurant {
  restaurant: ManagedRestaurant;
  commissionRate: number;
}

export const PARTNER_KEY = ['partner-restaurant'];

export function usePartnerRestaurant() {
  return useQuery({ queryKey: PARTNER_KEY, queryFn: () => api.get<PartnerRestaurant>('/partner/restaurant') });
}
