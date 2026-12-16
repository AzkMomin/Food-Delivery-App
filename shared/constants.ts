// Values used by BOTH the server and the website. Change business rules here.

export const ROLES = ['customer', 'restaurant', 'rider', 'admin', 'owner'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  customer: 'Customer',
  restaurant: 'Restaurant partner',
  rider: 'Delivery rider',
  admin: 'Admin',
  owner: 'Owner',
};

export const USER_STATUSES = ['active', 'pending', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const RESTAURANT_STATUSES = ['pending', 'active', 'suspended'] as const;
export type RestaurantStatus = (typeof RESTAURANT_STATUSES)[number];

export const ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready',
  'picked_up',
  'delivered',
  'cancelled',
  'rejected',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = ['placed', 'accepted', 'preparing', 'ready', 'picked_up'];

/** A rider can take an order while the restaurant is working on it. */
export const RIDER_CLAIMABLE_STATUSES: readonly OrderStatus[] = ['accepted', 'preparing', 'ready'];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  placed: 'Order placed',
  accepted: 'Accepted',
  preparing: 'Being prepared',
  ready: 'Ready for pickup',
  picked_up: 'On the way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  rejected: 'Declined by restaurant',
};

/**
 * The order life cycle: which status can follow which, and who may do it.
 * The server enforces this table; the screens use it to decide which buttons to show.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, readonly Role[]>>> = {
  placed: {
    accepted: ['restaurant', 'admin', 'owner'],
    rejected: ['restaurant', 'admin', 'owner'],
    cancelled: ['customer', 'admin', 'owner'],
  },
  accepted: {
    preparing: ['restaurant', 'admin', 'owner'],
    ready: ['restaurant', 'admin', 'owner'],
    cancelled: ['restaurant', 'admin', 'owner'],
  },
  preparing: {
    ready: ['restaurant', 'admin', 'owner'],
    // Lets the rider leave even if the kitchen forgot to tap "Ready".
    picked_up: ['rider', 'admin', 'owner'],
    cancelled: ['restaurant', 'admin', 'owner'],
  },
  ready: {
    picked_up: ['rider', 'admin', 'owner'],
    cancelled: ['admin', 'owner'],
  },
  picked_up: {
    delivered: ['rider', 'admin', 'owner'],
    cancelled: ['admin', 'owner'],
  },
  delivered: {},
  cancelled: {},
  rejected: {},
};

export function canTransition(from: OrderStatus, to: OrderStatus, role: Role): boolean {
  return ORDER_TRANSITIONS[from]?.[to]?.includes(role) ?? false;
}

export function isActiveStatus(status: OrderStatus): boolean {
  return ACTIVE_ORDER_STATUSES.includes(status);
}

/** Where each role lands after signing in. */
export function homePathFor(role: Role): string {
  switch (role) {
    case 'restaurant':
      return '/partner';
    case 'rider':
      return '/rider';
    case 'admin':
      return '/admin';
    case 'owner':
      return '/owner/sales';
    default:
      return '/';
  }
}

/** Where each role changes their name and password. */
export function accountPathFor(role: Role): string {
  switch (role) {
    case 'restaurant':
      return '/partner/account';
    case 'rider':
      return '/rider/account';
    case 'admin':
    case 'owner':
      return '/admin/account';
    default:
      return '/account';
  }
}

export const VEHICLE_TYPES = ['motorbike', 'scooter', 'bicycle', 'car'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const CUISINE_OPTIONS = [
  'North Indian',
  'South Indian',
  'Biryani',
  'Chinese',
  'Pizza',
  'Burgers',
  'Rolls',
  'Street Food',
  'Desserts',
  'Bakery',
  'Beverages',
  'Healthy',
  'Thali',
  'Seafood',
  'Mughlai',
  'Fast Food',
] as const;

/** Policy pages the owner writes in Settings. Each is linked in the footer once it has text. */
export const POLICIES = [
  { slug: 'terms', field: 'termsText', title: 'Terms of use' },
  { slug: 'privacy', field: 'privacyText', title: 'Privacy policy' },
  { slug: 'refunds', field: 'refundText', title: 'Cancellation and refunds' },
] as const;
export type PolicySlug = (typeof POLICIES)[number]['slug'];

export const LIMITS = {
  passwordMin: 8,
  passwordMax: 72,
  maxQuantityPerLine: 50,
  maxLinesPerOrder: 60,
  maxActiveDeliveriesPerRider: 2,
  maxAddresses: 10,
  maxUploadBytes: 1_500_000,
  /** A rider's location must be this fresh to go online, take, pick up or deliver orders. */
  riderLocationMaxAgeSeconds: 120,
} as const;

/** Online (taking orders), on a break (orders paused) or offline. */
export const RIDER_STATUSES = ['online', 'break', 'offline'] as const;
export type RiderStatus = (typeof RIDER_STATUSES)[number];
