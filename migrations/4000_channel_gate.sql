-- Shares salon-booking-db. All tables prefixed with gate_ for isolation.
CREATE TABLE IF NOT EXISTS gate_users (
  telegram_id TEXT PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  referred_by TEXT,
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK(is_verified IN (0, 1)),
  verified_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS gate_channels (
  id INTEGER PRIMARY KEY,
  chat_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  invite_url TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS gate_rewards (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  reward_url TEXT NOT NULL DEFAULT '',
  min_referrals INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS gate_claims (
  telegram_id TEXT NOT NULL REFERENCES gate_users(telegram_id),
  reward_id INTEGER NOT NULL REFERENCES gate_rewards(id),
  claimed_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(telegram_id, reward_id)
);

CREATE TABLE IF NOT EXISTS gate_admin_sessions (
  admin_telegram_id TEXT PRIMARY KEY,
  step TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
