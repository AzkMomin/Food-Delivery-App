-- Pickup and delivery codes, milestone times, rider trails, customer taste
-- preferences, meal-time notifications and dish spice levels.

-- Codes. delivery_otp (the customer's code) already exists.
--   pickup_otp: shown to the restaurant; the rider types it to take the food.
--   rider_code: shown to the rider; the restaurant or the customer can type it
--               instead, if the rider cannot enter their code.
ALTER TABLE orders ADD COLUMN pickup_otp text NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN rider_code text NOT NULL DEFAULT '';
UPDATE orders SET pickup_otp = (floor(random() * 9000) + 1000)::int::text WHERE pickup_otp = '';

-- Milestone times (placed_at, accepted_at, ready_at, picked_up_at and
-- delivered_at already exist) and where the rider was when assigned.
ALTER TABLE orders ADD COLUMN rider_assigned_at timestamptz;
ALTER TABLE orders ADD COLUMN reached_restaurant_at timestamptz;
ALTER TABLE orders ADD COLUMN reached_customer_at timestamptz;
ALTER TABLE orders ADD COLUMN assigned_from_lat double precision;
ALTER TABLE orders ADD COLUMN assigned_from_lng double precision;
-- How the hand-overs were confirmed: 'pickup_code' | 'delivery_code' | 'rider_code' | 'admin'.
ALTER TABLE orders ADD COLUMN pickup_method text;
ALTER TABLE orders ADD COLUMN delivery_method text;

-- Every event can say what kind it is and where the rider was.
ALTER TABLE order_events ADD COLUMN kind text NOT NULL DEFAULT 'status';
ALTER TABLE order_events ADD COLUMN lat double precision;
ALTER TABLE order_events ADD COLUMN lng double precision;

-- The path a rider took while carrying an order, for the admin's map.
CREATE TABLE rider_trail (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   integer NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  rider_id   integer REFERENCES users (id) ON DELETE SET NULL,
  lat        double precision NOT NULL,
  lng        double precision NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rider_trail_order_idx ON rider_trail (order_id, created_at);

-- What a customer likes to eat, asked right after sign-up.
CREATE TABLE customer_preferences (
  user_id     integer PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  diet        text[] NOT NULL DEFAULT '{}',
  tastes      text[] NOT NULL DEFAULT '{}',
  meal_alerts text[] NOT NULL DEFAULT '{lunch,snacks,dinner}',
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Browsers that agreed to get notifications.
CREATE TABLE push_subscriptions (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  endpoint     text NOT NULL UNIQUE,
  p256dh       text NOT NULL,
  auth         text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);

-- One meal-time suggestion per customer per meal per day, at most.
CREATE TABLE meal_notifications (
  user_id integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day     date NOT NULL,
  meal    text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, meal)
);

-- How spicy a dish is, set by the restaurant ('' when not set).
ALTER TABLE menu_items ADD COLUMN spice text NOT NULL DEFAULT '' CHECK (spice IN ('', 'mild', 'medium', 'hot'));
