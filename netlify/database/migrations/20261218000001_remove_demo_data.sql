-- The site is going live: remove everything that demo mode created.
-- Demo data is recognised by the demo email addresses and the demo restaurant
-- addresses (slugs). Accounts and restaurants people created themselves stay.
-- Turn DEMO_MODE off before deploying this, or demo mode adds the data again.

-- Orders that involve a demo restaurant or a demo person (items, events,
-- reviews and rider trails go with them).
DELETE FROM orders
WHERE restaurant_id IN (
    SELECT id FROM restaurants
    WHERE slug IN ('spice-route-kitchen', 'dosa-junction', 'biryani-bay', 'crust-and-co-pizzeria', 'wok-this-way',
                   'the-burger-barn', 'green-bowl', 'sweet-tooth-bakehouse', 'chai-and-chaat-corner', 'konkan-coast')
  )
  OR customer_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@demo.com')
  OR rider_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@demo.com');

DELETE FROM ledger_entries
WHERE restaurant_id IN (
    SELECT id FROM restaurants
    WHERE slug IN ('spice-route-kitchen', 'dosa-junction', 'biryani-bay', 'crust-and-co-pizzeria', 'wok-this-way',
                   'the-burger-barn', 'green-bowl', 'sweet-tooth-bakehouse', 'chai-and-chaat-corner', 'konkan-coast')
  )
  OR rider_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@demo.com');
UPDATE ledger_entries SET created_by = NULL
WHERE created_by IN (SELECT id FROM users WHERE lower(email) LIKE '%@demo.com');

-- The demo coupons.
DELETE FROM coupons WHERE code IN ('WELCOME50', 'FEAST20', 'FLAT75');

-- The demo restaurants (menus and favourites go with them).
DELETE FROM restaurants
WHERE slug IN ('spice-route-kitchen', 'dosa-junction', 'biryani-bay', 'crust-and-co-pizzeria', 'wok-this-way',
               'the-burger-barn', 'green-bowl', 'sweet-tooth-bakehouse', 'chai-and-chaat-corner', 'konkan-coast')
  OR owner_user_id IN (SELECT id FROM users WHERE lower(email) LIKE '%@demo.com');

-- The demo accounts (addresses and rider profiles go with them).
DELETE FROM users WHERE lower(email) LIKE '%@demo.com';

-- The demo support phone and email in Settings.
UPDATE settings SET data = data || '{"supportPhone": "", "supportEmail": ""}'::jsonb
WHERE data->>'supportPhone' = '9800000000' OR data->>'supportEmail' = 'help@demo.com';
