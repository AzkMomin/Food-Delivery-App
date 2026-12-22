-- Customers, riders and restaurants log in with their phone number and a 4-digit OTP.
-- Admins and owners keep email and password.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'mr', 'te'));

-- Finds an account by the last 10 digits, however the number was typed.
CREATE INDEX users_role_phone ON users (role, (right(regexp_replace(phone, '\D', '', 'g'), 10)));

-- The latest OTP for each number and role. Deleted once used.
CREATE TABLE otp_codes (
  role text NOT NULL CHECK (role IN ('customer', 'rider', 'restaurant')),
  phone text NOT NULL,
  code_hash text NOT NULL,
  -- Filled only while no SMS service is set up, so the owner can read codes out during testing.
  code_plain text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (role, phone)
);
