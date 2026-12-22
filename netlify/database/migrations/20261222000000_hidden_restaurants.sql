-- Restaurants an admin has hidden from one customer. No row means visible.
CREATE TABLE hidden_restaurants (
  customer_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id integer NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  hidden_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, restaurant_id)
);
CREATE INDEX hidden_restaurants_restaurant ON hidden_restaurants (restaurant_id);
