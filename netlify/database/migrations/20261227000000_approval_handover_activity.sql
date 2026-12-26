-- Orders wait for an admin first, riders have a photo and an activity log, and
-- riders hand their cash to the office with a request that staff approve.

-- 1. Approval. A new order is 'pending' until an admin approves it ('placed' = with the restaurant).
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'placed', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered', 'cancelled', 'rejected'));
-- When the restaurant got the order. Empty: it never reached the restaurant.
ALTER TABLE orders ADD COLUMN approved_at timestamptz;
UPDATE orders SET approved_at = placed_at;

-- 2. Riders: a photo customers see, and which way they are moving.
ALTER TABLE rider_profiles ADD COLUMN photo_url text NOT NULL DEFAULT '';
ALTER TABLE rider_profiles ADD COLUMN heading double precision; -- degrees, 0 = north
ALTER TABLE rider_profiles ADD COLUMN speed_kmh double precision;

-- 3. What a rider did besides orders: 'login' | 'logout' | 'online' | 'break' | 'offline'.
CREATE TABLE rider_activity (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rider_id   integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('login', 'logout', 'online', 'break', 'offline')),
  -- The phone or browser used, such as 'Android app'.
  device     text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rider_activity_rider_idx ON rider_activity (rider_id, created_at);
-- Riders working right now: their time online counts from here.
INSERT INTO rider_activity (rider_id, kind)
SELECT user_id, CASE WHEN break_started_at IS NULL THEN 'online' ELSE 'break' END FROM rider_profiles WHERE is_online;

-- 4. Cash a rider hands to the office. Approving one also writes a 'cash_deposit' ledger entry.
CREATE TABLE cash_handovers (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rider_id      integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  amount        integer NOT NULL CHECK (amount > 0),
  note          text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'cancelled')),
  requested_at  timestamptz NOT NULL DEFAULT now(),
  decided_by    integer REFERENCES users (id) ON DELETE SET NULL,
  decided_at    timestamptz,
  decision_note text NOT NULL DEFAULT '',
  ledger_id     integer REFERENCES ledger_entries (id) ON DELETE SET NULL
);
CREATE INDEX cash_handovers_status_idx ON cash_handovers (status, id DESC);
CREATE INDEX cash_handovers_decided_idx ON cash_handovers (decided_by);
-- One waiting request per rider.
CREATE UNIQUE INDEX cash_handovers_one_pending ON cash_handovers (rider_id) WHERE status = 'pending';

-- 5. Whose step it was: the rider who had the order at that moment, and who had it before a change.
ALTER TABLE order_events ADD COLUMN rider_id integer REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE order_events ADD COLUMN previous_rider_id integer REFERENCES users (id) ON DELETE SET NULL;
UPDATE order_events e SET rider_id = o.rider_id FROM orders o
WHERE o.id = e.order_id AND o.rider_id IS NOT NULL AND (e.created_at >= o.rider_assigned_at OR e.actor_id = o.rider_id);
CREATE INDEX order_events_rider_idx ON order_events (rider_id, created_at);
CREATE INDEX rider_trail_rider_idx ON rider_trail (rider_id, created_at);
