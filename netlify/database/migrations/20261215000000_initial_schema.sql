-- Initial database schema.
-- Money columns are integers in paise (1/100 rupee).
-- Never edit this file after it has been deployed; add a new migration instead.

CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL,
  phone         text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('customer', 'restaurant', 'rider', 'admin', 'owner')),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'disabled')),
  token_version integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));
CREATE INDEX users_role_idx ON users (role);

CREATE TABLE rider_profiles (
  user_id             integer PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  vehicle_type        text NOT NULL DEFAULT 'motorbike',
  vehicle_number      text NOT NULL DEFAULT '',
  is_online           boolean NOT NULL DEFAULT false,
  lat                 double precision,
  lng                 double precision,
  location_updated_at timestamptz
);

CREATE TABLE restaurants (
  id                 integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_user_id      integer REFERENCES users (id) ON DELETE SET NULL,
  name               text NOT NULL,
  slug               text NOT NULL UNIQUE,
  description        text NOT NULL DEFAULT '',
  cuisines           text[] NOT NULL DEFAULT '{}',
  phone              text NOT NULL DEFAULT '',
  address            text NOT NULL DEFAULT '',
  city               text NOT NULL DEFAULT '',
  pincode            text NOT NULL DEFAULT '',
  fssai_number       text NOT NULL DEFAULT '',
  lat                double precision,
  lng                double precision,
  image_url          text NOT NULL DEFAULT '',
  offer_text         text NOT NULL DEFAULT '',
  cost_for_two       integer NOT NULL DEFAULT 0 CHECK (cost_for_two >= 0),
  delivery_minutes   integer NOT NULL DEFAULT 35 CHECK (delivery_minutes > 0),
  min_order          integer NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  is_pure_veg        boolean NOT NULL DEFAULT false,
  is_open            boolean NOT NULL DEFAULT true,
  status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended')),
  commission_percent double precision CHECK (commission_percent IS NULL OR (commission_percent >= 0 AND commission_percent <= 100)),
  rating_avg         double precision NOT NULL DEFAULT 0,
  rating_count       integer NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX restaurants_owner_unique ON restaurants (owner_user_id) WHERE owner_user_id IS NOT NULL;
CREATE INDEX restaurants_status_idx ON restaurants (status);

CREATE TABLE menu_categories (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  restaurant_id integer NOT NULL REFERENCES restaurants (id) ON DELETE CASCADE,
  name          text NOT NULL,
  position      integer NOT NULL DEFAULT 0
);
CREATE INDEX menu_categories_restaurant_idx ON menu_categories (restaurant_id);

CREATE TABLE menu_items (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  restaurant_id integer NOT NULL REFERENCES restaurants (id) ON DELETE CASCADE,
  category_id   integer NOT NULL REFERENCES menu_categories (id) ON DELETE CASCADE,
  name          text NOT NULL,
  description   text NOT NULL DEFAULT '',
  price         integer NOT NULL CHECK (price >= 0),
  is_veg        boolean NOT NULL DEFAULT true,
  is_available  boolean NOT NULL DEFAULT true,
  is_bestseller boolean NOT NULL DEFAULT false,
  image_url     text NOT NULL DEFAULT '',
  option_groups jsonb NOT NULL DEFAULT '[]',
  position      integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX menu_items_restaurant_idx ON menu_items (restaurant_id);

CREATE TABLE addresses (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  label          text NOT NULL DEFAULT 'Home',
  recipient_name text NOT NULL,
  phone          text NOT NULL,
  line1          text NOT NULL,
  line2          text NOT NULL DEFAULT '',
  landmark       text NOT NULL DEFAULT '',
  city           text NOT NULL,
  pincode        text NOT NULL,
  lat            double precision,
  lng            double precision,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX addresses_user_idx ON addresses (user_id);

CREATE TABLE favorites (
  user_id       integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id integer NOT NULL REFERENCES restaurants (id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, restaurant_id)
);

CREATE TABLE coupons (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code             text NOT NULL UNIQUE,
  description      text NOT NULL DEFAULT '',
  kind             text NOT NULL CHECK (kind IN ('percent', 'flat')),
  value            integer NOT NULL CHECK (value > 0),
  max_discount     integer CHECK (max_discount IS NULL OR max_discount > 0),
  min_order        integer NOT NULL DEFAULT 0,
  per_user_limit   integer NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  total_limit      integer CHECK (total_limit IS NULL OR total_limit > 0),
  first_order_only boolean NOT NULL DEFAULT false,
  restaurant_id    integer REFERENCES restaurants (id) ON DELETE CASCADE,
  starts_at        timestamptz NOT NULL DEFAULT now(),
  ends_at          timestamptz,
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id                 integer GENERATED ALWAYS AS IDENTITY (START WITH 1001) PRIMARY KEY,
  client_request_id  text NOT NULL,
  customer_id        integer NOT NULL REFERENCES users (id),
  restaurant_id      integer NOT NULL REFERENCES restaurants (id),
  rider_id           integer REFERENCES users (id),
  status             text NOT NULL DEFAULT 'placed'
                     CHECK (status IN ('placed', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered', 'cancelled', 'rejected')),
  subtotal           integer NOT NULL,
  discount           integer NOT NULL DEFAULT 0,
  delivery_fee       integer NOT NULL DEFAULT 0,
  platform_fee       integer NOT NULL DEFAULT 0,
  tax                integer NOT NULL DEFAULT 0,
  total              integer NOT NULL,
  coupon_code        text,
  payment_method     text NOT NULL DEFAULT 'cod',
  payment_status     text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'refunded')),
  commission_percent double precision NOT NULL DEFAULT 0,
  commission_amount  integer NOT NULL DEFAULT 0,
  rider_payout       integer NOT NULL DEFAULT 0,
  address            jsonb NOT NULL,
  instructions       text NOT NULL DEFAULT '',
  delivery_otp       text NOT NULL,
  eta_minutes        integer NOT NULL DEFAULT 35,
  cancel_reason      text NOT NULL DEFAULT '',
  cancelled_by_role  text,
  placed_at          timestamptz NOT NULL DEFAULT now(),
  accepted_at        timestamptz,
  ready_at           timestamptz,
  picked_up_at       timestamptz,
  delivered_at       timestamptz,
  cancelled_at       timestamptz,
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX orders_idempotency ON orders (customer_id, client_request_id);
CREATE INDEX orders_customer_idx ON orders (customer_id, placed_at DESC);
CREATE INDEX orders_restaurant_idx ON orders (restaurant_id, status);
CREATE INDEX orders_rider_idx ON orders (rider_id, status);
CREATE INDEX orders_status_idx ON orders (status, placed_at);
CREATE INDEX orders_delivered_idx ON orders (delivered_at);

CREATE TABLE order_items (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     integer NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  menu_item_id integer REFERENCES menu_items (id) ON DELETE SET NULL,
  name         text NOT NULL,
  is_veg       boolean NOT NULL,
  unit_price   integer NOT NULL,
  quantity     integer NOT NULL CHECK (quantity > 0),
  options      jsonb NOT NULL DEFAULT '[]',
  line_total   integer NOT NULL
);
CREATE INDEX order_items_order_idx ON order_items (order_id);

CREATE TABLE order_events (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   integer NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  status     text NOT NULL,
  actor_id   integer REFERENCES users (id) ON DELETE SET NULL,
  actor_role text,
  note       text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON order_events (order_id);

CREATE TABLE reviews (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id      integer NOT NULL UNIQUE REFERENCES orders (id) ON DELETE CASCADE,
  customer_id   integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id integer NOT NULL REFERENCES restaurants (id) ON DELETE CASCADE,
  rider_id      integer REFERENCES users (id) ON DELETE SET NULL,
  rating        integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  rider_rating  integer CHECK (rider_rating BETWEEN 1 AND 5),
  comment       text NOT NULL DEFAULT '',
  is_hidden     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_restaurant_idx ON reviews (restaurant_id);

-- Money movements recorded by the owner: payouts and cash handed in by riders.
CREATE TABLE ledger_entries (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type          text NOT NULL CHECK (type IN ('restaurant_payout', 'rider_payout', 'cash_deposit')),
  restaurant_id integer REFERENCES restaurants (id),
  rider_id      integer REFERENCES users (id),
  amount        integer NOT NULL CHECK (amount > 0),
  note          text NOT NULL DEFAULT '',
  created_by    integer REFERENCES users (id),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE images (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uploaded_by  integer REFERENCES users (id) ON DELETE SET NULL,
  content_type text NOT NULL,
  data         bytea NOT NULL,
  size         integer NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE settings (
  id         integer PRIMARY KEY CHECK (id = 1),
  data       jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rate_limits (
  key          text PRIMARY KEY,
  hits         integer NOT NULL,
  window_start timestamptz NOT NULL
);
