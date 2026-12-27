-- Admins log in at the office. A new device, or another place, needs a one-time key from an owner.

-- Devices an owner's key was used on, and where. A device may be approved for several places.
CREATE TABLE admin_devices (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_hash  text NOT NULL,
  device_name  text NOT NULL DEFAULT '',
  lat          double precision NOT NULL,
  lng          double precision NOT NULL,
  approved_at  timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_devices_user_idx ON admin_devices (user_id, device_hash);

-- A login that waits for its key. Deleted once the key is used.
CREATE TABLE admin_login_requests (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_hash text NOT NULL,
  device_name text NOT NULL DEFAULT '',
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  -- Readable, because an owner reads it out to the admin.
  login_key   text NOT NULL,
  attempts    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  UNIQUE (user_id, device_hash)
);
