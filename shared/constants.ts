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

// ---------- Logging in with a phone number ----------

/** These people log in with a phone number and an OTP. Admins and owners use email and password. */
export const PHONE_ROLES = ['customer', 'rider', 'restaurant'] as const;
export type PhoneRole = (typeof PHONE_ROLES)[number];
export const isPhoneRole = (role: Role): role is PhoneRole => (PHONE_ROLES as readonly Role[]).includes(role);
export const OTP_MINUTES = 3;
export const OTP_TRIES = 5;
/** Seconds before a new OTP can be asked for. */
export const OTP_RESEND_SECONDS = 30;

export const LANGUAGES = [
  { id: 'en', label: 'English', english: 'English' },
  { id: 'hi', label: 'हिन्दी', english: 'Hindi' },
  { id: 'mr', label: 'मराठी', english: 'Marathi' },
  { id: 'te', label: 'తెలుగు', english: 'Telugu' },
] as const;
export type Language = (typeof LANGUAGES)[number]['id'];
export const LANGUAGE_IDS = LANGUAGES.map((l) => l.id) as [Language, ...Language[]];

export const USER_STATUSES = ['active', 'pending', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const RESTAURANT_STATUSES = ['pending', 'active', 'suspended'] as const;
export type RestaurantStatus = (typeof RESTAURANT_STATUSES)[number];

/** pending: waits for an admin. placed: the admin approved it and the restaurant has it. */
export const ORDER_STATUSES = ['pending', 'placed', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered', 'cancelled', 'rejected'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = ['pending', 'placed', 'accepted', 'preparing', 'ready', 'picked_up'];

/** A rider can take an order while the restaurant is working on it. */
export const RIDER_CLAIMABLE_STATUSES: readonly OrderStatus[] = ['accepted', 'preparing', 'ready'];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Waiting for approval',
  placed: 'Waiting for restaurant',
  accepted: 'Order confirmed',
  preparing: 'Being prepared',
  ready: 'Ready for pickup',
  picked_up: 'On the way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  rejected: 'Declined by restaurant',
};

/** The same steps in the admin's words: they say what the restaurant did. */
export const ADMIN_STATUS_LABELS: Record<OrderStatus, string> = {
  ...STATUS_LABELS,
  pending: 'Needs your approval',
  accepted: 'Accepted by restaurant',
};

/** Admins give an order to a rider only after the restaurant has accepted it. */
export function canAssignRider(status: OrderStatus): boolean {
  return isActiveStatus(status) && status !== 'pending' && status !== 'placed';
}

/**
 * The order life cycle: which status can follow which, and who may do it.
 * The server enforces this table; the screens use it to decide which buttons to show.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, readonly Role[]>>> = {
  pending: {
    placed: ['admin', 'owner'],
    cancelled: ['customer', 'admin', 'owner'],
  },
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

/** Papers the office keeps for each rider. */
export const RIDER_DOCUMENTS = [
  { kind: 'aadhaar', label: 'Aadhaar card' },
  { kind: 'rc', label: 'Vehicle RC' },
  { kind: 'pan', label: 'PAN card' },
  { kind: 'licence', label: 'Driving licence' },
] as const;
export type RiderDocumentKind = (typeof RIDER_DOCUMENTS)[number]['kind'];

/** What the app remembers about a rider's day, besides orders. */
export const RIDER_ACTIVITY = ['login', 'logout', 'online', 'break', 'offline'] as const;
export type RiderActivityKind = (typeof RIDER_ACTIVITY)[number];

/** Cash a rider hands to the office. */
export const HANDOVER_STATUSES = ['pending', 'approved', 'declined', 'cancelled'] as const;
export type HandoverStatus = (typeof HANDOVER_STATUSES)[number];

/** The three phone apps. The website is used by everyone except riders. */
export const APP_KINDS = ['customer', 'rider', 'partner'] as const;
export type AppKind = (typeof APP_KINDS)[number];
/** Header the phone apps send with every request. */
export const APP_HEADER = 'X-App-Kind';
/** Who each app is for. */
export const APP_ROLES: Record<AppKind, readonly Role[]> = {
  customer: ['customer'],
  rider: ['rider'],
  partner: ['restaurant', 'admin', 'owner'],
};
export const APP_NAMES: Record<AppKind, string> = {
  customer: 'Wahh! Zaika',
  rider: 'Wahh! Zaika Rider',
  partner: 'Wahh! Zaika Partner',
};
/** The app a role uses on a phone. */
export function appForRole(role: Role): AppKind {
  return role === 'customer' ? 'customer' : role === 'rider' ? 'rider' : 'partner';
}

// Android test builds, published by .github/workflows/phone-apps.yml. Replace with Play Store
// and App Store links once the apps are published there.
export const TEST_APPS_URL = 'https://github.com/AzkMomin/Food-Delivery-App/releases/download/test-apps';
export const TEST_APK: Record<AppKind, string> = {
  customer: `${TEST_APPS_URL}/Wahh-Zaika.apk`,
  rider: `${TEST_APPS_URL}/Wahh-Zaika-Rider.apk`,
  partner: `${TEST_APPS_URL}/Wahh-Zaika-Partner.apk`,
};

// ---------- Delivery area ----------

/** A rider closer than this to the restaurant or the customer counts as "reached". */
export const REACHED_RADIUS_KM = 0.15;

// ---------- Pickup and delivery codes ----------

/** How a hand-over was confirmed. */
/** Pickup and delivery codes are for orders paid online. Cash orders are confirmed with a button. */
export const needsCodes = (paymentMethod: string) => paymentMethod !== 'cod';

export const HANDOVER_METHODS = ['pickup_code', 'delivery_code', 'rider_code', 'button', 'admin'] as const;
export type HandoverMethod = (typeof HANDOVER_METHODS)[number];

export const PICKUP_METHOD_LABELS: Record<HandoverMethod, string> = {
  pickup_code: "Rider typed the restaurant's pickup code",
  delivery_code: "Rider typed the restaurant's pickup code",
  rider_code: "Restaurant typed the rider's code",
  button: 'Confirmed without a code (cash order)',
  admin: 'Marked by an admin',
};
export const DELIVERY_METHOD_LABELS: Record<HandoverMethod, string> = {
  pickup_code: "Rider typed the customer's delivery code",
  delivery_code: "Rider typed the customer's delivery code",
  rider_code: "Customer typed the rider's code",
  button: 'Confirmed without a code (cash order)',
  admin: 'Marked by an admin',
};

/** What an order event records, besides status changes. */
export const EVENT_KINDS = [
  'status',
  'rider_assigned',
  'rider_reassigned',
  'rider_removed',
  'reached_restaurant',
  'reached_customer',
  'wrong_code',
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Wrong codes allowed per order and step before the step locks for 15 minutes. */
export const CODE_ATTEMPTS = 5;

// ---------- What customers like ----------

export const DIETS = ['veg', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];

export const TASTES = [
  {
    id: 'hot',
    label: 'Hot & spicy',
    hint: 'The more mirchi, the better',
    emoji: '🌶️🌶️🌶️',
  },
  { id: 'medium', label: 'Medium spicy', hint: 'A little kick', emoji: '🌶️' },
  {
    id: 'mild',
    label: 'Mild & soothing',
    hint: 'Easy on the spice',
    emoji: '🥛',
  },
  {
    id: 'tangy',
    label: 'Chatpata & tangy',
    hint: 'Chaat, imli, nimbu',
    emoji: '🍋',
  },
  {
    id: 'creamy',
    label: 'Rich & creamy',
    hint: 'Butter, malai, makhani',
    emoji: '🧈',
  },
  {
    id: 'crispy',
    label: 'Crispy & fried',
    hint: 'Pakode, fries, dosa',
    emoji: '🍟',
  },
  {
    id: 'cheesy',
    label: 'Cheesy & loaded',
    hint: 'Pizza, burgers, extra cheese',
    emoji: '🧀',
  },
  {
    id: 'sweet',
    label: 'Sweet tooth',
    hint: 'Mithai, desserts, shakes',
    emoji: '🍰',
  },
  {
    id: 'healthy',
    label: 'Healthy & light',
    hint: 'Salads, grills, idli',
    emoji: '🥗',
  },
] as const;
export type Taste = (typeof TASTES)[number]['id'];
export const TASTE_IDS = TASTES.map((t) => t.id) as [Taste, ...Taste[]];

export const SPICE_LEVELS = ['mild', 'medium', 'hot'] as const;
export type SpiceLevel = (typeof SPICE_LEVELS)[number];
export const SPICE_LABELS: Record<SpiceLevel, string> = {
  mild: 'Mild',
  medium: 'Medium spicy',
  hot: 'Hot & spicy',
};

/**
 * Meal times in the store's time zone (24-hour clock). Suggestions follow the
 * meal; notifications go out at `alertHour`:30 for the meals a customer chose.
 */
export const MEALS = [
  {
    id: 'breakfast',
    label: 'Breakfast',
    emoji: '☕',
    from: 7,
    to: 11,
    alertHour: 8,
  },
  { id: 'lunch', label: 'Lunch', emoji: '🍛', from: 12, to: 15, alertHour: 12 },
  {
    id: 'snacks',
    label: 'Evening snacks',
    emoji: '🥟',
    from: 16,
    to: 19,
    alertHour: 17,
  },
  {
    id: 'dinner',
    label: 'Dinner',
    emoji: '🍽️',
    from: 19,
    to: 23,
    alertHour: 20,
  },
  {
    id: 'latenight',
    label: 'Late-night cravings',
    emoji: '🌙',
    from: 23,
    to: 7,
    alertHour: null,
  },
] as const;
export type MealId = (typeof MEALS)[number]['id'];
/** Meals a customer can get a notification for. */
export const ALERT_MEALS = MEALS.filter((m) => m.alertHour !== null).map((m) => m.id) as MealId[];
export const DEFAULT_MEAL_ALERTS: MealId[] = ['lunch', 'snacks', 'dinner'];
