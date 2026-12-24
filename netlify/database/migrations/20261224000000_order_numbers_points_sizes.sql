-- 1. Order numbers people can read: date-time-number, such as 241226-211130-1
--    (24 Dec 2026, 21:11:30, first order of the day). The last part starts at 1 every day.
CREATE TABLE order_counters (
  day  date PRIMARY KEY,
  last integer NOT NULL
);
ALTER TABLE orders ADD COLUMN order_no text;

-- Orders that exist already get their number from the day they were placed.
UPDATE orders o SET order_no = to_char(n.local, 'DDMMYY-HH24MISS') || '-' || n.position
FROM (
  SELECT id, placed_at AT TIME ZONE 'Asia/Kolkata' AS local,
         row_number() OVER (PARTITION BY (placed_at AT TIME ZONE 'Asia/Kolkata')::date ORDER BY placed_at, id) AS position
  FROM orders
) n
WHERE n.id = o.id;
INSERT INTO order_counters (day, last)
SELECT (placed_at AT TIME ZONE 'Asia/Kolkata')::date, COUNT(*) FROM orders GROUP BY 1;

ALTER TABLE orders ALTER COLUMN order_no SET NOT NULL;
CREATE UNIQUE INDEX orders_order_no ON orders (order_no);

-- The database gives the number, so two orders at the same moment can never share one.
CREATE FUNCTION give_order_number() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  zone text;
  local_time timestamp;
  position integer;
BEGIN
  SELECT data->>'timezone' INTO zone FROM settings WHERE id = 1;
  local_time := NEW.placed_at AT TIME ZONE COALESCE(NULLIF(zone, ''), 'Asia/Kolkata');
  INSERT INTO order_counters AS c (day, last) VALUES (local_time::date, 1)
    ON CONFLICT (day) DO UPDATE SET last = c.last + 1
    RETURNING c.last INTO position;
  NEW.order_no := to_char(local_time, 'DDMMYY-HH24MISS') || '-' || position;
  RETURN NEW;
END;
$$;
CREATE TRIGGER orders_give_number BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION give_order_number();

-- 2. Refer a friend: points. One point is worth ₹1.
ALTER TABLE users ADD COLUMN referral_code text;
ALTER TABLE users ADD COLUMN referred_by integer REFERENCES users (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX users_referral_code ON users (referral_code) WHERE referral_code IS NOT NULL;

CREATE TABLE points_entries (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  points     integer NOT NULL CHECK (points <> 0),
  -- referred: a friend's first order arrived. welcome: your own first order after using a code.
  -- used: spent on an order. returned: that order was cancelled.
  kind       text NOT NULL CHECK (kind IN ('referred', 'welcome', 'used', 'returned')),
  order_id   integer REFERENCES orders (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX points_entries_user ON points_entries (user_id);
-- The same thing is never counted twice.
CREATE UNIQUE INDEX points_entries_once ON points_entries (order_id, user_id, kind);

-- Points spent on an order. Their value is part of orders.discount.
ALTER TABLE orders ADD COLUMN points_used integer NOT NULL DEFAULT 0 CHECK (points_used >= 0);

-- 3. Sizes. Restaurants typed the full price of each size (regular 150, large 250) in a box that
--    was added on top of the dish price, so a 150 dish cost 300. Where every size of the first
--    "must pick one" group costs at least as much as the dish itself, those are full prices.
--    The dish now costs its cheapest size, and the other sizes only add the difference.
WITH size_groups AS (
  SELECT i.id, g.group_index, i.price AS dish_price,
         (SELECT MIN((c->>'price')::int) FROM jsonb_array_elements(g.option_group->'choices') c) AS cheapest
  FROM menu_items i
  CROSS JOIN LATERAL (
    SELECT value AS option_group, (ordinality - 1)::int AS group_index
    FROM jsonb_array_elements(i.option_groups) WITH ORDINALITY
    WHERE (value->>'min')::int = 1 AND (value->>'max')::int = 1
    ORDER BY ordinality LIMIT 1
  ) g
)
UPDATE menu_items i
SET price = s.cheapest,
    option_groups = jsonb_set(
      jsonb_set(i.option_groups, ARRAY[s.group_index::text, 'isSize'], 'true'),
      ARRAY[s.group_index::text, 'choices'],
      (SELECT jsonb_agg(jsonb_set(c.value, '{price}', to_jsonb((c.value->>'price')::int - s.cheapest)) ORDER BY c.ordinality)
       FROM jsonb_array_elements(i.option_groups->s.group_index->'choices') WITH ORDINALITY c)
    )
FROM size_groups s
WHERE s.id = i.id AND s.dish_price > 0 AND s.cheapest >= s.dish_price;

-- Groups already called "Size" with real extra prices keep their prices and show as sizes.
UPDATE menu_items i
SET option_groups = jsonb_set(i.option_groups, ARRAY[g.group_index::text, 'isSize'], 'true')
FROM (
  SELECT m.id, (ordinality - 1)::int AS group_index
  FROM menu_items m CROSS JOIN LATERAL jsonb_array_elements(m.option_groups) WITH ORDINALITY
  WHERE lower(trim(value->>'name')) = 'size' AND (value->>'min')::int = 1 AND (value->>'max')::int = 1
) g
WHERE g.id = i.id AND NOT jsonb_path_exists(i.option_groups, '$[*] ? (@.isSize == true)');
