// The shape of the data that travels between the server and the website.

import type { Corner } from './geo.ts';
import type {
  Diet,
  EventKind,
  HandoverMethod,
  HandoverStatus,
  Language,
  MealId,
  OrderStatus,
  PhoneRole,
  PolicySlug,
  RestaurantStatus,
  RiderActivityKind,
  RiderDocumentKind,
  RiderStatus,
  Role,
  SpiceLevel,
  Taste,
  UserStatus,
  VehicleType,
} from './constants.ts';

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: UserStatus;
  language: Language;
  /** False for people who joined with only a phone number. */
  hasPassword: boolean;
  createdAt: string;
}

/** An OTP waiting to be typed, shown to the owner while no SMS service is set up. */
export interface LoginCode {
  role: PhoneRole;
  phone: string;
  code: string;
  /** Null for someone new. */
  name: string | null;
  expiresAt: string;
}

/** A customer's points and their code for friends. */
export interface Rewards {
  code: string;
  balance: number;
  friendsJoined: number;
  /** May still enter a friend's code: no order placed and no code used yet. */
  canUseCode: boolean;
  referrerPoints: number;
  friendPoints: number;
  entries: { id: number; points: number; kind: PointsKind; at: string }[];
}

export type PointsKind = 'referred' | 'welcome' | 'used' | 'returned';

/** What a rider's phone needs to know when to ring. */
export interface RiderPing {
  id: number;
  orderNo: string;
  status: OrderStatus;
  restaurantName: string;
}

/** Everything an admin or owner sees about one customer. */
export interface CustomerDetail {
  user: User;
  preferences: CustomerPreferences | null;
  addresses: Address[];
  orders: { total: number; delivered: number; cancelled: number; lastAt: string | null };
  /** Names of the restaurants ordered from most, best first. */
  favouriteRestaurants: string[];
  rewards: Rewards;
  referredBy: string | null;
}

export interface SessionUser extends User {
  restaurantId: number | null;
}

export interface PublicSettings {
  appName: string;
  tagline: string;
  supportPhone: string;
  supportEmail: string;
  currency: string;
  locale: string;
  deliveryFee: number;
  freeDeliveryAbove: number;
  platformFee: number;
  acceptingOrders: boolean;
  /** Riders may also work on the website (normally only in the Rider app). */
  riderWebAccess: boolean;
  /** Download links for the Rider app, shown to riders on the website. */
  riderAppAndroidUrl: string;
  riderAppIosUrl: string;
  /** Orders are taken only inside the delivery zone: see shared/geo.ts (0 km = anywhere). */
  serviceAreaName: string;
  serviceAreaLat: number;
  serviceAreaLng: number;
  serviceAreaKm: number;
  /** The corners of the delivery zone on the map. */
  serviceAreaCorners: Corner[];
  /** Riders may take nearby orders themselves. Off: an admin assigns every order. */
  riderSelfAssign: boolean;
  /** Points for bringing a friend, and for the friend, after the friend's first delivered order (1 point = ₹1; both 0 = off). */
  referrerPoints: number;
  friendPoints: number;
}

/** Full settings. Only owners can read or change these. */
export interface Settings extends PublicSettings {
  timezone: string;
  defaultCommissionPercent: number;
  riderPayoutPerDelivery: number;
  maxDeliveryKm: number;
  serviceablePincodes: string[];
  /** An admin approves every new order before the restaurant gets it. */
  orderApproval: boolean;
  /** Admins log in only at the office, or with a key from an owner. Changed under Owner > Admin access. */
  officeLock: boolean;
  officeLat: number | null;
  officeLng: number | null;
  officeRadiusMetres: number;
  termsText: string;
  privacyText: string;
  refundText: string;
}

export interface DemoAccount {
  role: Role;
  email: string;
  password: string;
}

export interface AppConfig {
  settings: PublicSettings;
  demoAccounts: DemoAccount[] | null;
  /** Demo mode was switched on for a live site (DEMO_MODE=true). */
  demoOnLiveSite: boolean;
  /** Policy pages that have text. */
  policies: PolicySlug[];
  /** For browser notifications; null when the server has no notification keys. */
  /** False while no SMS service is set up: the owner reads the OTPs out. */
  smsReady: boolean;
  pushPublicKey: string | null;
}

export interface OptionChoice {
  id: string;
  name: string;
  price: number;
}

export interface OptionGroup {
  id: string;
  name: string;
  min: number;
  max: number;
  /** Sizes: each choice is shown with its full price. `price` in a choice is always what it adds to the dish price. */
  isSize?: boolean;
  choices: OptionChoice[];
}

export interface MenuItem {
  id: number;
  categoryId: number;
  name: string;
  description: string;
  price: number;
  isVeg: boolean;
  isAvailable: boolean;
  isBestseller: boolean;
  imageUrl: string;
  optionGroups: OptionGroup[];
  /** How spicy the restaurant says it is ('' when not set). */
  spice: SpiceLevel | '';
}

export interface MenuCategory {
  id: number;
  name: string;
  position: number;
  items: MenuItem[];
}

export interface RestaurantSummary {
  /** Matches the signed-in customer's tastes. */
  forYou?: boolean;
  id: number;
  slug: string;
  name: string;
  description: string;
  cuisines: string[];
  address: string;
  city: string;
  imageUrl: string;
  offerText: string;
  ratingAvg: number;
  ratingCount: number;
  deliveryMinutes: number;
  costForTwo: number;
  minOrder: number;
  isOpen: boolean;
  isPureVeg: boolean;
}

export interface RestaurantDetail extends RestaurantSummary {
  phone: string;
  pincode: string;
  fssaiNumber: string;
  lat: number | null;
  lng: number | null;
  categories: MenuCategory[];
}

export interface DishHit {
  itemId: number;
  name: string;
  price: number;
  isVeg: boolean;
  restaurantSlug: string;
  restaurantName: string;
  imageUrl: string;
  /** Menu section and cuisines, used to pick the drawing when the dish has no photo. */
  artHints: string[];
}

export interface ManagedRestaurant extends RestaurantSummary {
  phone: string;
  pincode: string;
  fssaiNumber: string;
  lat: number | null;
  lng: number | null;
  status: RestaurantStatus;
  /** Only present for owners. */
  commissionPercent?: number | null;
  partner: { id: number; name: string; email: string; phone: string; status: UserStatus } | null;
  createdAt: string;
}

export interface Address {
  id: number;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
}

export type DeliveryAddress = Omit<Address, 'id'>;

export interface CartSelection {
  groupId: string;
  choiceIds: string[];
}

export interface CartLineInput {
  menuItemId: number;
  quantity: number;
  selections: CartSelection[];
}

export interface OrderLine {
  menuItemId: number | null;
  name: string;
  isVeg: boolean;
  unitPrice: number;
  quantity: number;
  options: string[];
  lineTotal: number;
}

export interface Bill {
  subtotal: number;
  discount: number;
  deliveryFee: number;
  platformFee: number;
  /** Only orders from before 27 December 2026 have tax. */
  tax: number;
  total: number;
  /** Points used, in whole rupees. Their value is included in `discount`. */
  pointsUsed: number;
}

export interface Quote extends Bill {
  /** The customer's points, and how many this order can use. */
  pointsBalance: number;
  pointsUsable: number;
  lines: OrderLine[];
  couponCode: string | null;
  couponMessage: string | null;
  minOrder: number;
  restaurantOpen: boolean;
  acceptingOrders: boolean;
  deliveryProblem: string | null;
}

export interface Coupon {
  id: number;
  code: string;
  description: string;
  kind: 'percent' | 'flat';
  value: number;
  maxDiscount: number | null;
  minOrder: number;
  perUserLimit: number;
  totalLimit: number | null;
  firstOrderOnly: boolean;
  restaurantId: number | null;
  startsAt: string;
  endsAt: string | null;
  isActive: boolean;
  timesUsed?: number;
}

export interface OrderEvent {
  status: OrderStatus;
  kind: EventKind;
  note: string;
  at: string;
  /** Who did it, for staff ("Neha (admin)"); empty for others. */
  by: string;
  /** Where the rider was at that moment, for staff. */
  lat: number | null;
  lng: number | null;
}

/** When each step of an order happened (null: not yet, or skipped). */
export interface OrderMilestones {
  placedAt: string;
  /** An admin approved it, and the restaurant got it. */
  approvedAt: string | null;
  acceptedAt: string | null;
  readyAt: string | null;
  riderAssignedAt: string | null;
  reachedRestaurantAt: string | null;
  pickedUpAt: string | null;
  reachedCustomerAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
}

export interface Review {
  id: number;
  orderId: number;
  orderNo?: string;
  rating: number;
  riderRating: number | null;
  comment: string;
  customerName: string;
  restaurantName?: string;
  isHidden?: boolean;
  createdAt: string;
}

export interface OrderListItem {
  id: number;
  /** Date-time-number, such as 241226-211130-1. */
  orderNo: string;
  status: OrderStatus;
  placedAt: string;
  restaurantId: number;
  restaurantName: string;
  restaurantSlug: string;
  restaurantImageUrl: string;
  /** Used to pick the drawing when the restaurant has no photo. */
  restaurantCuisines: string[];
  itemsSummary: string;
  itemCount: number;
  customerName: string;
  riderId: number | null;
  riderName: string | null;
  paymentMethod: string;
  paymentStatus: string;
  hasReview: boolean;
  /** Hidden from admins (sales figures are for owners and the restaurant). */
  total: number | null;
}

export interface OrderDetail {
  id: number;
  orderNo: string;
  /** Paid online: pickup and delivery need codes. Cash orders do not. */
  needsCodes: boolean;
  status: OrderStatus;
  placedAt: string;
  etaMinutes: number;
  cancelReason: string;
  cancelledByRole: Role | null;
  restaurant: {
    id: number;
    slug: string;
    name: string;
    phone: string;
    address: string;
    city: string;
    lat: number | null;
    lng: number | null;
    imageUrl: string;
  };
  customer: { name: string; phone: string };
  rider: {
    id: number;
    name: string;
    phone: string;
    vehicleNumber: string;
    photoUrl: string;
    lat: number | null;
    lng: number | null;
    heading: number | null;
    locationUpdatedAt: string | null;
  } | null;
  /** Delivery pin is inside the delivery area. */
  address: DeliveryAddress;
  instructions: string;
  items: OrderLine[];
  bill: Bill;
  couponCode: string | null;
  paymentMethod: string;
  paymentStatus: string;
  /** The customer's delivery code: seen by the customer (and staff). The rider types it at the door. */
  deliveryOtp: string | null;
  /** The restaurant's pickup code: seen by the restaurant (and staff). The rider types it at pickup. */
  pickupCode: string | null;
  /**
   * The rider's code for this order: seen by the rider (and staff). The restaurant or the
   * customer can type it instead, if the rider cannot type their code.
   */
  riderCode: string | null;
  pickupMethod: HandoverMethod | null;
  deliveryMethod: HandoverMethod | null;
  milestones: OrderMilestones;
  /** Staff only: where the rider was when the order was assigned, and the path taken since. */
  assignedFrom: { lat: number; lng: number } | null;
  trail: { lat: number; lng: number; at: string }[] | null;
  /** Newest last. Staff see who did what and where the rider was. */
  events: OrderEvent[];
  review: Review | null;
}

export interface RiderProfile {
  status: RiderStatus;
  /** When the current break started, if on a break. */
  breakStartedAt: string | null;
  isOnline: boolean;
  vehicleType: VehicleType;
  vehicleNumber: string;
  photoUrl: string;
  lat: number | null;
  lng: number | null;
}

export interface RiderJob {
  id: number;
  status: OrderStatus;
  restaurantName: string;
  restaurantAddress: string;
  dropArea: string;
  distanceKm: number | null;
  itemCount: number;
  total: number;
  paymentMethod: string;
  payout: number;
  placedAt: string;
}

export interface PeriodEarnings {
  deliveries: number;
  earnings: number;
}

export interface RiderEarnings {
  /** Asked to hand over, waiting for the office. */
  pendingHandover: CashHandover | null;
  today: PeriodEarnings;
  week: PeriodEarnings;
  month: PeriodEarnings;
  allTime: PeriodEarnings;
  paidOut: number;
  unpaid: number;
  cashInHand: number;
}

export interface SalesTotals {
  orders: number;
  delivered: number;
  cancelled: number;
  grossValue: number;
  itemSales: number;
  discounts: number;
  deliveryFees: number;
  platformFees: number;
  tax: number;
  commission: number;
  riderPayouts: number;
  netRevenue: number;
  averageOrderValue: number;
}

export interface SalesReport {
  from: string;
  to: string;
  totals: SalesTotals;
  daily: { date: string; orders: number; grossValue: number; netRevenue: number }[];
  byRestaurant: { restaurantId: number; name: string; orders: number; itemSales: number; commission: number; partnerEarnings: number }[];
  topItems: { name: string; restaurantName: string; quantity: number; sales: number }[];
}

export interface PartnerSalesReport {
  from: string;
  to: string;
  totals: { orders: number; itemSales: number; commission: number; netEarnings: number; averageOrderValue: number };
  daily: { date: string; orders: number; itemSales: number; netEarnings: number }[];
  topItems: { name: string; quantity: number; sales: number }[];
  balance: { earned: number; paid: number; outstanding: number };
}

export interface PayoutsSummary {
  restaurants: { restaurantId: number; name: string; earned: number; paid: number; outstanding: number }[];
  riders: { riderId: number; name: string; earned: number; paid: number; outstanding: number; cashInHand: number }[];
}

export type LedgerType = 'restaurant_payout' | 'rider_payout' | 'cash_deposit';

export interface LedgerEntry {
  id: number;
  type: LedgerType;
  partyName: string;
  amount: number;
  note: string;
  createdByName: string;
  createdAt: string;
}

/** A rider hands cash to the office; an admin or owner approves it. */
export interface CashHandover {
  id: number;
  riderId: number;
  riderName: string;
  amount: number;
  note: string;
  status: HandoverStatus;
  requestedAt: string;
  /** Who approved or declined it, and when. */
  decidedByName: string | null;
  decidedByRole: Role | null;
  decidedAt: string | null;
  decisionNote: string;
}

export interface HandoverList extends Page<CashHandover> {
  /** How many wait, and what they add up to. */
  pending: { count: number; amount: number };
  /** What the shown filters add up to. */
  amount: number;
  /** For the filters. */
  riders: { id: number; name: string }[];
  approvers: { id: number; name: string }[];
}

interface AdminPlace {
  id: number;
  /** The admin's name. */
  name: string;
  device: string;
  lat: number;
  lng: number;
  metresFromOffice: number | null;
}

/** An admin's login that waits for a key. Only owners see the key. */
export interface AdminLoginRequest extends AdminPlace {
  key: string;
  expiresAt: string;
}

export interface AdminDevice extends AdminPlace {
  approvedAt: string;
  lastUsedAt: string;
}

export interface RiderDetails {
  address: string;
  alternatePhone: string;
  licenceNumber: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
}

/** What the office keeps about a rider: seen by that rider, admins and owners. */
export interface RiderFile {
  riderId: number;
  name: string;
  phone: string;
  email: string;
  vehicleType: VehicleType;
  vehicleNumber: string;
  details: RiderDetails;
  documents: { kind: RiderDocumentKind; uploadedAt: string }[];
}

/** One moment in a rider's day. */
export interface RiderMoment {
  at: string;
  kind: RiderActivityKind | 'assigned' | 'reached_restaurant' | 'picked_up' | 'reached_customer' | 'delivered' | 'removed' | 'cancelled' | 'handover';
  /** The phone or browser, for logins. */
  device?: string;
  orderId?: number;
  orderNo?: string;
  restaurantName?: string;
  amount?: number;
}

export interface RiderDay {
  day: string;
  moments: RiderMoment[];
  deliveries: number;
  onlineMinutes: number;
  /** Cash from customers not handed over yet. */
  cashInHand: number;
}

/** One rider, for admins: where they are, what they are doing, and their day. */
export interface RiderDetail {
  rider: LiveRider;
  day: RiderDay;
  /** The path driven that day while carrying orders. */
  trail: { lat: number; lng: number; at: string }[];
}

export interface AdminOverview {
  /** Orders waiting for approval, oldest first: the screen rings for these. */
  approvals: { id: number; orderNo: string; restaurantName: string; itemCount: number }[];
  /** Cash requests waiting for approval. */
  handovers: { id: number; riderName: string; amount: number }[];
  ordersToday: number;
  deliveredToday: number;
  cancelledToday: number;
  activeOrders: number;
  awaitingAcceptance: number;
  unassignedOrders: number;
  ridersOnline: number;
  activeRestaurants: number;
  customers: number;
  pendingRestaurants: number;
  pendingRiders: number;
}

export interface AdminUser extends User {
  restaurantName: string | null;
  /** Customers: how many restaurants an admin has hidden from them. */
  hiddenRestaurants: number;
  rider: (RiderProfile & { activeDeliveries: number; documents: number }) | null;
}

export interface Page<T> {
  items: T[];
  total: number;
}

// ---------- Admin live board ----------

/** An order in a rider's hands, with where they have to go. */
export interface RiderTask {
  id: number;
  orderNo: string;
  status: OrderStatus;
  restaurantName: string;
  restaurantLat: number | null;
  restaurantLng: number | null;
  customerName: string;
  customerLat: number | null;
  customerLng: number | null;
  reachedRestaurant: boolean;
  reachedCustomer: boolean;
}

export interface LiveRider {
  id: number;
  name: string;
  phone: string;
  vehicleNumber: string;
  status: RiderStatus;
  lat: number | null;
  lng: number | null;
  locationUpdatedAt: string | null;
  photoUrl: string;
  /** Which way they are moving (degrees, 0 = north) and how fast; null when standing still or unknown. */
  heading: number | null;
  speedKmh: number | null;
  /** Orders the rider is carrying or going to collect. */
  orders: RiderTask[];
  deliveredToday: number;
}

export interface LiveOrder {
  id: number;
  orderNo: string;
  status: OrderStatus;
  restaurant: {
    id: number;
    name: string;
    phone: string;
    address: string;
    lat: number | null;
    lng: number | null;
  };
  customer: {
    name: string;
    phone: string;
    address: string;
    lat: number | null;
    lng: number | null;
  };
  rider: LiveRider | null;
  milestones: OrderMilestones;
  itemCount: number;
  paymentMethod: string;
  /** Something that needs an admin's eye, or null. */
  warning: string | null;
}

export interface LiveBoard {
  orders: LiveOrder[];
  riders: LiveRider[];
  generatedAt: string;
}

/** A rider an admin can assign, with how far they are from the restaurant. */
export interface RiderChoice extends LiveRider {
  distanceKm: number | null;
  activeOrders: number;
}

// ---------- What customers like ----------

export interface CustomerPreferences {
  diet: Diet[];
  tastes: Taste[];
  mealAlerts: MealId[];
}

export interface SuggestedDish extends DishHit {
  restaurantId: number;
  /** Why it was picked, in a few words ("Spicy, the way you like it"). */
  reason: string;
}

export interface MealSuggestion {
  meal: MealId;
  /** False when the meal is coming up rather than now. */
  now: boolean;
  title: string;
  subtitle: string;
  dishes: SuggestedDish[];
}
