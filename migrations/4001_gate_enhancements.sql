-- Additive migration: webhook dedup, check cooldown, reward type.
CREATE TABLE IF NOT EXISTS gate_processed_updates (
  update_id INTEGER PRIMARY KEY,
  processed_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_gate_processed_updates_at
  ON gate_processed_updates(processed_at);

ALTER TABLE gate_users ADD COLUMN last_checked_at INTEGER;

ALTER TABLE gate_rewards ADD COLUMN reward_type TEXT NOT NULL DEFAULT 'link';
