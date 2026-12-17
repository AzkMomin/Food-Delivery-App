// Sample restaurants, people and past orders: always on your own computer, and on a
// server only while DEMO_MODE=true (see server/node.ts and netlify/functions/api.mts).
// With demo mode off, a server removes the demo data at start (removeDemoData below).
import type { Role } from '../../shared/constants.ts';
import { percentOf } from '../../shared/money.ts';
import type { DemoAccount, OptionGroup } from '../../shared/types.ts';
import type { Db, Queryable } from '../db/types.ts';
import { hashPassword } from '../lib/password.ts';
import { updateRestaurantRating } from '../services/reviews.ts';
import { DEFAULT_SETTINGS } from '../services/settings.ts';

const PASSWORD = 'demo1234';

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { role: 'customer', email: 'customer@demo.com', password: PASSWORD },
  { role: 'restaurant', email: 'partner@demo.com', password: PASSWORD },
  { role: 'rider', email: 'rider@demo.com', password: PASSWORD },
  { role: 'admin', email: 'admin@demo.com', password: PASSWORD },
  { role: 'owner', email: 'owner@demo.com', password: PASSWORD },
];

type Item = [name: string, rupees: number, veg: boolean, description: string, extra?: { best?: boolean; groups?: OptionGroup[] }];

interface DemoRestaurant {
  name: string;
  slug: string;
  cuisines: string[];
  area: string;
  pincode: string;
  lat: number;
  lng: number;
  costForTwo: number;
  minutes: number;
  veg: boolean;
  offer: string;
  description: string;
  open?: boolean;
  partnerEmail?: string;
  menu: [category: string, items: Item[]][];
}

const size = (large: number): OptionGroup => ({
  id: 'size',
  name: 'Choose size',
  min: 1,
  max: 1,
  choices: [
    { id: 'regular', name: 'Regular', price: 0 },
    { id: 'large', name: 'Large', price: large * 100 },
  ],
});

const addOns = (list: [string, string, number][]): OptionGroup => ({
  id: 'addons',
  name: 'Add-ons',
  min: 0,
  max: list.length,
  choices: list.map(([id, name, price]) => ({ id, name, price: price * 100 })),
});

const RESTAURANTS: DemoRestaurant[] = [
  {
    name: 'Spice Route Kitchen',
    slug: 'spice-route-kitchen',
    cuisines: ['North Indian', 'Mughlai', 'Thali'],
    area: 'Dhamankar Naka',
    pincode: '421302',
    lat: 19.2996,
    lng: 73.0817,
    costForTwo: 550,
    minutes: 35,
    veg: false,
    offer: 'Free dessert above ₹799',
    description: 'Slow-cooked curries and tandoor breads made to order.',
    partnerEmail: 'partner@demo.com',
    menu: [
      [
        'Starters',
        [
          ['Paneer Tikka', 249, true, 'Charred cottage cheese with mint chutney', { best: true }],
          ['Chicken Tikka', 299, false, 'Boneless chicken marinated overnight'],
          ['Hara Bhara Kebab', 189, true, 'Spinach and pea patties, lightly fried'],
        ],
      ],
      [
        'Main Course',
        [
          ['Dal Makhani', 229, true, 'Black lentils simmered with butter and cream', { best: true }],
          ['Butter Chicken', 349, false, 'Tandoori chicken in tomato-butter gravy', { best: true, groups: [size(150)] }],
          ['Kadai Paneer', 269, true, 'Paneer and peppers in a spiced masala'],
        ],
      ],
      [
        'Breads & Rice',
        [
          ['Butter Naan', 55, true, 'Soft tandoor bread brushed with butter'],
          ['Garlic Naan', 70, true, 'Naan topped with garlic and coriander'],
          ['Jeera Rice', 159, true, 'Basmati rice tempered with cumin'],
        ],
      ],
    ],
  },
  {
    name: 'Dosa Junction',
    slug: 'dosa-junction',
    cuisines: ['South Indian', 'Beverages'],
    area: 'Shivaji Chowk',
    pincode: '421302',
    lat: 19.2933,
    lng: 73.0555,
    costForTwo: 300,
    minutes: 25,
    veg: true,
    offer: '',
    description: 'Crisp dosas, fluffy idlis and filter coffee.',
    partnerEmail: 'partner2@demo.com',
    menu: [
      [
        'Dosas',
        [
          ['Masala Dosa', 120, true, 'Potato masala, sambar and two chutneys', { best: true, groups: [addOns([['ghee', 'Extra ghee', 25], ['cheese', 'Cheese', 40]])] }],
          ['Mysore Masala Dosa', 140, true, 'Spicy red chutney inside'],
          ['Set Dosa', 110, true, 'Three soft dosas'],
        ],
      ],
      [
        'Tiffin',
        [
          ['Idli Sambar', 80, true, 'Three steamed idlis', { best: true }],
          ['Medu Vada', 90, true, 'Two crisp lentil vadas'],
          ['Upma', 75, true, 'Semolina cooked with vegetables'],
        ],
      ],
      ['Drinks', [['Filter Coffee', 50, true, 'Strong South Indian coffee'], ['Buttermilk', 40, true, 'Spiced and chilled']]],
    ],
  },
  {
    name: 'Biryani Bay',
    slug: 'biryani-bay',
    cuisines: ['Biryani', 'Mughlai'],
    area: 'Kalyan Road',
    pincode: '421302',
    lat: 19.2889,
    lng: 73.0743,
    costForTwo: 450,
    minutes: 40,
    veg: false,
    offer: '20% off above ₹399',
    description: 'Dum biryani sealed and cooked over a slow flame.',
    partnerEmail: 'partner3@demo.com',
    menu: [
      [
        'Biryani',
        [
          ['Chicken Dum Biryani', 279, false, 'Served with raita and salan', { best: true, groups: [size(140), addOns([['egg', 'Boiled egg', 20], ['raita', 'Extra raita', 30]])] }],
          ['Mutton Biryani', 389, false, 'Tender mutton and long-grain rice', { groups: [size(180)] }],
          ['Veg Dum Biryani', 229, true, 'Seasonal vegetables and paneer', { groups: [size(110)] }],
        ],
      ],
      ['Kebabs', [['Seekh Kebab', 259, false, 'Minced chicken skewers'], ['Chicken 65', 239, false, 'Fiery and crisp', { best: true }]]],
      ['Desserts', [['Phirni', 90, true, 'Saffron rice pudding'], ['Gulab Jamun (2 pcs)', 70, true, 'Warm and syrupy']]],
    ],
  },
  {
    name: 'Crust & Co. Pizzeria',
    slug: 'crust-and-co-pizzeria',
    cuisines: ['Pizza', 'Fast Food'],
    area: 'Anjur Phata Road',
    pincode: '421302',
    lat: 19.311,
    lng: 73.0282,
    costForTwo: 600,
    minutes: 35,
    veg: false,
    offer: 'Buy 2 get garlic bread',
    description: 'Hand-stretched pizzas baked in a stone oven.',
    menu: [
      [
        'Pizzas',
        [
          ['Margherita', 249, true, 'Tomato, mozzarella and basil', { groups: [size(160), addOns([['olives', 'Olives', 40], ['jalapeno', 'Jalapeños', 40], ['cheese', 'Extra cheese', 80]])] }],
          ['Farmhouse Veg', 329, true, 'Onion, capsicum, mushroom and corn', { best: true, groups: [size(180)] }],
          ['Pepper Chicken', 379, false, 'Roast chicken with cracked pepper', { best: true, groups: [size(200)] }],
        ],
      ],
      ['Sides', [['Garlic Bread', 149, true, 'With cheesy dip'], ['Peri Peri Fries', 129, true, 'Crispy and spicy']]],
    ],
  },
  {
    name: 'Wok This Way',
    slug: 'wok-this-way',
    cuisines: ['Chinese', 'Fast Food'],
    area: 'Kamatghar',
    pincode: '421305',
    lat: 19.3155,
    lng: 73.0919,
    costForTwo: 400,
    minutes: 30,
    veg: false,
    offer: '',
    description: 'Indo-Chinese favourites straight from a hot wok.',
    menu: [
      ['Noodles & Rice', [['Veg Hakka Noodles', 169, true, 'Tossed with crunchy vegetables', { best: true }], ['Chicken Fried Rice', 209, false, 'Smoky wok-fried rice'], ['Schezwan Noodles', 189, true, 'Hot and tangy']]],
      ['Starters', [['Chilli Paneer', 219, true, 'Crispy paneer in chilli sauce'], ['Chicken Manchurian', 249, false, 'In a garlic-soy gravy'], ['Veg Spring Rolls', 149, true, 'Four crisp rolls']]],
    ],
  },
  {
    name: 'The Burger Barn',
    slug: 'the-burger-barn',
    cuisines: ['Burgers', 'Fast Food', 'Beverages'],
    area: 'Padmanagar',
    pincode: '421302',
    lat: 19.3117,
    lng: 73.0384,
    costForTwo: 400,
    minutes: 30,
    veg: false,
    offer: 'Combos from ₹199',
    description: 'Juicy burgers, loaded fries and thick shakes.',
    menu: [
      ['Burgers', [['Crispy Veg Burger', 129, true, 'Vegetable patty, slaw and sauce', { groups: [addOns([['cheese', 'Cheese slice', 30]])] }], ['Grilled Chicken Burger', 179, false, 'Char-grilled fillet', { best: true, groups: [addOns([['cheese', 'Cheese slice', 30], ['patty', 'Extra patty', 70]])] }], ['Paneer Supreme Burger', 169, true, 'Spiced paneer steak']]],
      ['Sides & Shakes', [['Loaded Fries', 149, true, 'Cheese and jalapeños'], ['Chocolate Shake', 139, true, 'Thick and creamy'], ['Cold Coffee', 119, true, 'With ice cream']]],
    ],
  },
  {
    name: 'Green Bowl',
    slug: 'green-bowl',
    cuisines: ['Healthy', 'Beverages'],
    area: 'Temghar',
    pincode: '421305',
    lat: 19.2852,
    lng: 73.0386,
    costForTwo: 450,
    minutes: 30,
    veg: true,
    offer: '',
    description: 'Fresh salads, grain bowls and cold-pressed juices.',
    menu: [
      ['Bowls', [['Quinoa Power Bowl', 289, true, 'Quinoa, chickpeas and tahini', { best: true }], ['Paneer Protein Bowl', 269, true, 'Grilled paneer with brown rice'], ['Sprout Salad', 149, true, 'Sprouts, pomegranate and lemon']]],
      ['Juices', [['Green Detox', 129, true, 'Spinach, apple and ginger'], ['Watermelon Cooler', 99, true, 'No added sugar']]],
    ],
  },
  {
    name: 'Sweet Tooth Bakehouse',
    slug: 'sweet-tooth-bakehouse',
    cuisines: ['Bakery', 'Desserts'],
    area: 'Vanjarpatti Naka',
    pincode: '421302',
    lat: 19.3047,
    lng: 73.0863,
    costForTwo: 350,
    minutes: 30,
    veg: true,
    offer: '',
    description: 'Eggless cakes, brownies and fresh bakes every day.',
    menu: [
      ['Cakes', [['Chocolate Truffle Cake (500g)', 549, true, 'Rich dark chocolate', { best: true }], ['Red Velvet Pastry', 129, true, 'Cream cheese frosting']]],
      ['Treats', [['Walnut Brownie', 99, true, 'Fudgy and warm'], ['Choco Chip Cookies (4)', 119, true, 'Buttery and soft'], ['Mango Cheesecake', 189, true, 'Seasonal favourite']]],
    ],
  },
  {
    name: 'Chai & Chaat Corner',
    slug: 'chai-and-chaat-corner',
    cuisines: ['Street Food', 'Beverages'],
    area: 'Bhiwandi Bypass Road',
    pincode: '421302',
    lat: 19.2904,
    lng: 73.0571,
    costForTwo: 200,
    minutes: 25,
    veg: true,
    offer: '',
    description: 'Mumbai-style street snacks and cutting chai.',
    open: false,
    menu: [['Snacks', [['Pav Bhaji', 140, true, 'Buttery bhaji with two pav', { best: true }], ['Sev Puri', 70, true, 'Sweet, spicy and crunchy'], ['Vada Pav (2)', 60, true, 'The classic']]], ['Chai', [['Cutting Chai', 20, true, 'Strong and milky'], ['Masala Chai', 30, true, 'With ginger and cardamom']]]],
  },
];

/** Small predictable random generator so the demo looks the same every time. */
function randomizer(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (state * 48271) % 2147483647;
    return state % max;
  };
}

async function addUser(db: Queryable, hash: string, user: { name: string; email: string; phone: string; role: Role; status?: string }) {
  const [row] = await db.query<{ id: number }>(
    'INSERT INTO users (name, email, phone, password_hash, role, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
    [user.name, user.email, user.phone, hash, user.role, user.status ?? 'active'],
  );
  return row!.id;
}

/**
 * Adds demo restaurants, orders and accounts. Normally only into an empty
 * database. With besideRealData (demo mode on a live trial site) it adds them
 * next to the real accounts, once.
 */
export async function seedDemoData(db: Db, options: { besideRealData?: boolean } = {}): Promise<boolean> {
  const [existing] = options.besideRealData
    ? await db.query("SELECT id FROM users WHERE lower(email) = 'owner@demo.com'")
    : await db.query('SELECT id FROM users LIMIT 1');
  if (existing) return false;
  const hash = await hashPassword(PASSWORD);
  const random = randomizer(20261215);

  await db.transaction(async (tx) => {
    await addUser(tx, hash, { name: 'Aarav Sharma', email: 'owner@demo.com', phone: '9800000001', role: 'owner' });
    const adminId = await addUser(tx, hash, { name: 'Neha Kulkarni', email: 'admin@demo.com', phone: '9800000002', role: 'admin' });

    const riders: number[] = [];
    for (const [name, email, phone, vehicle, lat, lng] of [
      ['Ravi Jadhav', 'rider@demo.com', '9800000011', 'MH04AB1234', 19.297, 73.0718],
      ['Imran Shaikh', 'rider2@demo.com', '9800000012', 'MH04CD5678', 19.2915, 73.0623],
    ] as const) {
      const id = await addUser(tx, hash, { name, email, phone, role: 'rider' });
      await tx.query(
        'INSERT INTO rider_profiles (user_id, vehicle_type, vehicle_number, is_online, lat, lng, location_updated_at) VALUES ($1,$2,$3,true,$4,$5,now())',
        [id, 'motorbike', vehicle, lat, lng],
      );
      riders.push(id);
    }
    const pendingRider = await addUser(tx, hash, {
      name: 'Sunil Pawar',
      email: 'newrider@demo.com',
      phone: '9800000013',
      role: 'rider',
      status: 'pending',
    });
    await tx.query("INSERT INTO rider_profiles (user_id, vehicle_type, vehicle_number) VALUES ($1, 'scooter', 'MH04EF9012')", [pendingRider]);

    const customers: { id: number; name: string; phone: string }[] = [];
    for (const [name, email, phone] of [
      ['Priya Deshmukh', 'customer@demo.com', '9800000021'],
      ['Rahul Mehta', 'rahul@demo.com', '9800000022'],
      ['Sara Fernandes', 'sara@demo.com', '9800000023'],
    ] as const) {
      customers.push({ id: await addUser(tx, hash, { name, email, phone, role: 'customer' }), name, phone });
    }

    const addresses: Record<number, object> = {};
    const places: [string, string, string, string, number, number][] = [
      ['Flat 402, Shanti Residency', 'Nizampura', '421302', 'Near the masjid', 19.301, 73.0793],
      ['B-12, Lake View Society', 'Kalyan Road', '421302', 'Opposite the school', 19.3105, 73.0397],
      ['21, Rose Villa', 'Kamatghar', '421305', '', 19.2875, 73.0538],
    ];
    for (const [index, customer] of customers.entries()) {
      const [line1, line2, pincode, landmark, lat, lng] = places[index]!;
      await tx.query(
        `INSERT INTO addresses (user_id, label, recipient_name, phone, line1, line2, landmark, city, pincode, lat, lng)
         VALUES ($1,'Home',$2,$3,$4,$5,$6,'Bhiwandi',$7,$8,$9)`,
        [customer.id, customer.name, customer.phone, line1, line2, landmark, pincode, lat, lng],
      );
      addresses[customer.id] = {
        label: 'Home',
        recipientName: customer.name,
        phone: customer.phone,
        line1,
        line2,
        landmark,
        city: 'Bhiwandi',
        pincode,
        lat,
        lng,
      };
    }
    await tx.query(
      `INSERT INTO addresses (user_id, label, recipient_name, phone, line1, line2, city, pincode)
       VALUES ($1,'Work','Priya Deshmukh','9800000021','4th floor, Orbit Towers','Dhamankar Naka','Bhiwandi','421302')`,
      [customers[0]!.id],
    );

    interface MenuEntry {
      id: number;
      name: string;
      price: number;
      veg: boolean;
      groups: OptionGroup[];
    }
    const restaurantIds: { id: number; partnerId: number | null; items: MenuEntry[]; minutes: number }[] = [];
    const partnerNames = ['Vikram Singh', 'Lakshmi Iyer', 'Farhan Qureshi'];
    let partnerIndex = 0;

    for (const r of RESTAURANTS) {
      let ownerId: number | null = null;
      if (r.partnerEmail) {
        ownerId = await addUser(tx, hash, { name: partnerNames[partnerIndex]!, email: r.partnerEmail, phone: `98000001${10 + partnerIndex}`, role: 'restaurant' });
        partnerIndex += 1;
      }
      const [restaurant] = await tx.query<{ id: number }>(
        // The all-zero FSSAI number is an obvious placeholder for the demo.
        `INSERT INTO restaurants (owner_user_id, name, slug, description, cuisines, phone, address, city, pincode, lat, lng, offer_text,
           cost_for_two, delivery_minutes, min_order, is_pure_veg, is_open, fssai_number, status)
         VALUES ($1,$2,$3,$4,$5,'9800000200',$6,'Bhiwandi',$7,$8,$9,$10,$11,$12,9900,$13,$14,'00000000000000','active') RETURNING id`,
        [
          ownerId,
          r.name,
          r.slug,
          r.description,
          r.cuisines,
          r.area,
          r.pincode,
          r.lat,
          r.lng,
          r.offer,
          r.costForTwo * 100,
          r.minutes,
          r.veg,
          r.open ?? true,
        ],
      );
      const items: MenuEntry[] = [];
      for (const [position, [categoryName, categoryItems]] of r.menu.entries()) {
        const [category] = await tx.query<{ id: number }>(
          'INSERT INTO menu_categories (restaurant_id, name, position) VALUES ($1,$2,$3) RETURNING id',
          [restaurant!.id, categoryName, position],
        );
        for (const [name, rupees, veg, description, extra] of categoryItems) {
          const [item] = await tx.query<{ id: number }>(
            `INSERT INTO menu_items (restaurant_id, category_id, name, description, price, is_veg, is_bestseller, option_groups)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING id`,
            [restaurant!.id, category!.id, name, description, rupees * 100, veg, extra?.best ?? false, JSON.stringify(extra?.groups ?? [])],
          );
          items.push({ id: item!.id, name, price: rupees * 100, veg, groups: extra?.groups ?? [] });
        }
      }
      restaurantIds.push({ id: restaurant!.id, partnerId: ownerId, items, minutes: r.minutes });
    }

    // One restaurant waiting for approval.
    const pendingPartner = await addUser(tx, hash, { name: 'Anita Rao', email: 'newpartner@demo.com', phone: '9800000190', role: 'restaurant', status: 'pending' });
    await tx.query(
      `INSERT INTO restaurants (owner_user_id, name, slug, cuisines, phone, address, city, pincode, status)
       VALUES ($1,'Konkan Coast','konkan-coast',$2,'9800000190','Kalher Road','Bhiwandi','421302','pending')`,
      [pendingPartner, ['Seafood', 'Thali']],
    );

    await tx.query(
      `INSERT INTO coupons (code, description, kind, value, max_discount, min_order, per_user_limit, first_order_only)
       VALUES ('WELCOME50', '50% off your first order, up to ₹100', 'percent', 50, 10000, 19900, 1, true),
              ('FEAST20', '20% off orders above ₹399, up to ₹150', 'percent', 20, 15000, 39900, 5, false),
              ('FLAT75', '₹75 off orders above ₹499', 'flat', 7500, NULL, 49900, 3, false)
       ON CONFLICT (code) DO NOTHING`,
    );
    await tx.query('INSERT INTO settings (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING', [
      JSON.stringify({ ...DEFAULT_SETTINGS, supportPhone: '9800000000', supportEmail: 'help@demo.com' }),
    ]);

    // Past and current orders so every screen has something to show.
    interface PlannedOrder {
      customer: number;
      restaurant: number;
      status: 'placed' | 'preparing' | 'ready' | 'delivered' | 'cancelled';
      placedAt: number;
      rider: number | null;
    }

    const now = Date.now();
    const DAY = 24 * 60 * 60_000;
    const IST_OFFSET = 330 * 60_000; // Bhiwandi is in India, which has no daylight saving
    const todayStart = Math.floor((now + IST_OFFSET) / DAY) * DAY - IST_OFFSET;
    /** A lunch or dinner time, so the demo never shows food ordered at 3 am. */
    const mealTime = (daysAgo: number) => {
      const minuteOfDay = random(2) === 0 ? 12 * 60 + random(170) : 19 * 60 + random(200);
      return todayStart - daysAgo * DAY + minuteOfDay * 60_000;
    };

    const plan: PlannedOrder[] = [];
    for (let day = 29; day >= 0; day -= 1) {
      const count = 1 + random(4);
      for (let n = 0; n < count; n += 1) {
        const placedAt = mealTime(day);
        const cancelled = random(12) === 0;
        const customer = random(3);
        const restaurant = random(8);
        const rider = random(2);
        if (placedAt > now - 90 * 60_000) continue; // not old enough to be finished
        plan.push({ customer, restaurant, status: cancelled ? 'cancelled' : 'delivered', placedAt, rider: cancelled ? null : rider });
      }
    }
    // Orders in progress right now.
    plan.push({ customer: 1, restaurant: 0, status: 'placed', placedAt: now - 3 * 60_000, rider: null });
    plan.push({ customer: 2, restaurant: 0, status: 'preparing', placedAt: now - 12 * 60_000, rider: null });
    plan.push({ customer: 1, restaurant: 2, status: 'ready', placedAt: now - 25 * 60_000, rider: 1 });
    // Oldest first, so order numbers rise with time as they would in real use.
    plan.sort((a, b) => a.placedAt - b.placedAt);

    let requestNumber = 0;
    const addOrder = async (order: PlannedOrder) => {
      const restaurant = restaurantIds[order.restaurant]!;
      // Each dish appears once per order, the way the cart builds it.
      const pool = [...restaurant.items];
      const lines = Array.from({ length: 1 + random(3) }, () => {
        const [item] = pool.splice(random(pool.length), 1);
        const choices = item!.groups.filter((g) => g.min > 0).map((g) => g.choices[random(g.choices.length)]!);
        const unit = item!.price + choices.reduce((sum, c) => sum + c.price, 0);
        const quantity = 1 + random(2);
        return { item: item!, unit, quantity, options: choices.map((c) => c.name) };
      });
      const subtotal = lines.reduce((sum, l) => sum + l.unit * l.quantity, 0);
      const deliveryFee = subtotal >= DEFAULT_SETTINGS.freeDeliveryAbove ? 0 : DEFAULT_SETTINGS.deliveryFee;
      const tax = percentOf(subtotal, DEFAULT_SETTINGS.taxPercent) + percentOf(deliveryFee + DEFAULT_SETTINGS.platformFee, DEFAULT_SETTINGS.feeTaxPercent);
      const total = subtotal + deliveryFee + DEFAULT_SETTINGS.platformFee + tax;
      const delivered = order.status === 'delivered';
      const cancelled = order.status === 'cancelled';
      const customerId = customers[order.customer]!.id;
      const riderId = order.rider === null ? null : riders[order.rider]!;
      requestNumber += 1;

      // [status, minutes after placing, who did it]
      const kitchen = { id: restaurant.partnerId ?? adminId, role: restaurant.partnerId ? 'restaurant' : 'admin' };
      const steps: [status: string, minute: number, actor: { id: number | null; role: string }][] = [
        ['placed', 0, { id: customerId, role: 'customer' }],
      ];
      if (cancelled) steps.push(['cancelled', 3, { id: customerId, role: 'customer' }]);
      if (order.status === 'preparing' || order.status === 'ready' || delivered) {
        steps.push(['accepted', 2, kitchen], ['preparing', 4, kitchen]);
      }
      if (order.status === 'ready' || delivered) steps.push(['ready', 16, kitchen]);
      if (delivered) {
        steps.push(['picked_up', 20, { id: riderId, role: 'rider' }], ['delivered', 28 + random(15), { id: riderId, role: 'rider' }]);
      }
      const timeOf = (status: string) => {
        const step = steps.find((s) => s[0] === status);
        return step ? new Date(order.placedAt + step[1] * 60_000).toISOString() : null;
      };

      const [row] = await tx.query<{ id: number }>(
        `INSERT INTO orders (client_request_id, customer_id, restaurant_id, rider_id, status, subtotal, delivery_fee, platform_fee, tax, total,
           payment_status, commission_percent, commission_amount, rider_payout, address, delivery_otp, eta_minutes, cancel_reason, cancelled_by_role,
           placed_at, accepted_at, ready_at, picked_up_at, delivered_at, cancelled_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
         RETURNING id`,
        [
          `demo-${requestNumber}-seed`,
          customerId,
          restaurant.id,
          riderId,
          order.status,
          subtotal,
          deliveryFee,
          DEFAULT_SETTINGS.platformFee,
          tax,
          total,
          delivered ? 'paid' : 'pending',
          DEFAULT_SETTINGS.defaultCommissionPercent,
          percentOf(subtotal, DEFAULT_SETTINGS.defaultCommissionPercent),
          delivered ? DEFAULT_SETTINGS.riderPayoutPerDelivery : 0,
          JSON.stringify(addresses[customerId]),
          String(1000 + random(9000)),
          restaurant.minutes,
          cancelled ? 'Ordered by mistake' : '',
          cancelled ? 'customer' : null,
          timeOf('placed'),
          timeOf('accepted'),
          timeOf('ready'),
          timeOf('picked_up'),
          timeOf('delivered'),
          timeOf('cancelled'),
        ],
      );
      for (const line of lines) {
        await tx.query(
          `INSERT INTO order_items (order_id, menu_item_id, name, is_veg, unit_price, quantity, options, line_total)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
          [row!.id, line.item.id, line.item.name, line.item.veg, line.unit, line.quantity, JSON.stringify(line.options), line.unit * line.quantity],
        );
      }
      for (const [status, , actor] of steps) {
        await tx.query('INSERT INTO order_events (order_id, status, actor_id, actor_role, created_at) VALUES ($1,$2,$3,$4,$5)', [
          row!.id,
          status,
          actor.id,
          actor.role,
          timeOf(status),
        ]);
      }
      return { id: row!.id, deliveredAt: timeOf('delivered') };
    };

    const feedback = ['Loved it, still hot when it arrived.', 'Good food and quick delivery.', 'Tasty, portion could be bigger.', 'Packed very neatly.', ''];
    for (const planned of plan) {
      const { id, deliveredAt } = await addOrder(planned);
      // Leave recent deliveries unrated, so there is something to rate in the demo.
      if (planned.status === 'delivered' && planned.placedAt < now - 2 * DAY && random(2) === 0) {
        await tx.query(
          `INSERT INTO reviews (order_id, customer_id, restaurant_id, rider_id, rating, rider_rating, comment, created_at)
           SELECT id, customer_id, restaurant_id, rider_id, $2, $3, $4, $5 FROM orders WHERE id = $1`,
          [id, 3 + random(3), 4 + random(2), feedback[random(feedback.length)]!, deliveredAt],
        );
      }
    }

    for (const r of restaurantIds) await updateRestaurantRating(tx, r.id);
  });
  return true;
}

// ---------- Removing demo data when demo mode is switched off ----------

const DEMO_SLUGS = `'spice-route-kitchen', 'dosa-junction', 'biryani-bay', 'crust-and-co-pizzeria', 'wok-this-way',
  'the-burger-barn', 'green-bowl', 'sweet-tooth-bakehouse', 'chai-and-chaat-corner', 'konkan-coast'`;
const DEMO_PEOPLE = `SELECT id FROM users WHERE lower(email) LIKE '%@demo.com'`;

/**
 * Deletes what demo mode added: the demo accounts (any @demo.com email), the demo
 * restaurants, their orders and the demo coupons. Accounts and restaurants people
 * created themselves stay. Same as migration 20261218000001_remove_demo_data.sql.
 */
export const REMOVE_DEMO_SQL = `
DELETE FROM orders
WHERE restaurant_id IN (SELECT id FROM restaurants WHERE slug IN (${DEMO_SLUGS}))
  OR customer_id IN (${DEMO_PEOPLE})
  OR rider_id IN (${DEMO_PEOPLE});
DELETE FROM ledger_entries
WHERE restaurant_id IN (SELECT id FROM restaurants WHERE slug IN (${DEMO_SLUGS}))
  OR rider_id IN (${DEMO_PEOPLE});
UPDATE ledger_entries SET created_by = NULL WHERE created_by IN (${DEMO_PEOPLE});
DELETE FROM coupons WHERE code IN ('WELCOME50', 'FEAST20', 'FLAT75');
DELETE FROM restaurants WHERE slug IN (${DEMO_SLUGS}) OR owner_user_id IN (${DEMO_PEOPLE});
DELETE FROM users WHERE lower(email) LIKE '%@demo.com';
UPDATE settings SET data = data || '{"supportPhone": "", "supportEmail": ""}'::jsonb
WHERE data->>'supportPhone' = '9800000000' OR data->>'supportEmail' = 'help@demo.com';
`;

/**
 * On a server with demo mode off, demo data should not exist. If some is found
 * (demo mode was on before), it is removed. Returns true when something was removed.
 */
export async function removeDemoData(db: Db): Promise<boolean> {
  const [found] = await db.query(
    `SELECT 1 FROM users WHERE lower(email) LIKE '%@demo.com'
     UNION ALL SELECT 1 FROM restaurants WHERE slug IN (${DEMO_SLUGS})
     LIMIT 1`,
  );
  if (!found) return false;
  await db.transaction((tx) => tx.exec(REMOVE_DEMO_SQL));
  return true;
}
