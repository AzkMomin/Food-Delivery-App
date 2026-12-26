// One colour for each stage of an order, the same on every screen:
//   new order: green, restaurant accepted: orange, rider assigned: purple,
//   picked up: yellow, delivered: green, cancelled or rejected: red.
import type { OrderStatus } from '../../shared/constants.ts';

export type OrderTone = 'new' | 'accepted' | 'assigned' | 'picked' | 'delivered' | 'stopped';

export function orderTone(status: OrderStatus, hasRider: boolean): OrderTone {
  switch (status) {
    case 'pending':
    case 'placed':
      return hasRider ? 'assigned' : 'new';
    case 'accepted':
    case 'preparing':
    case 'ready':
      return hasRider ? 'assigned' : 'accepted';
    case 'picked_up':
      return 'picked';
    case 'delivered':
      return 'delivered';
    default:
      return 'stopped';
  }
}

/** Short words for the badge when a rider is on the order but the food is not picked up. */
export const RIDER_ASSIGNED_LABEL = 'Rider assigned';
