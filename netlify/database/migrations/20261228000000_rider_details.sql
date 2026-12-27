-- What the office keeps about a rider: licence, address, second number, bank account and
-- photos of their papers. Papers are private: they are not in "images", which anyone can open.

CREATE TABLE rider_details (
  user_id         integer PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  address         text NOT NULL DEFAULT '',
  alternate_phone text NOT NULL DEFAULT '',
  licence_number  text NOT NULL DEFAULT '',
  account_name    text NOT NULL DEFAULT '',
  account_number  text NOT NULL DEFAULT '',
  ifsc            text NOT NULL DEFAULT '',
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rider_documents (
  rider_id     integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('aadhaar', 'rc', 'pan', 'licence')),
  content_type text NOT NULL,
  data         bytea NOT NULL,
  uploaded_by  integer REFERENCES users (id) ON DELETE SET NULL,
  uploaded_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rider_id, kind)
);
