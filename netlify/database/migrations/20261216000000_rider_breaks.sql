-- Riders can take a break. While break_started_at is set they get no new orders.
ALTER TABLE rider_profiles ADD COLUMN break_started_at timestamptz;
