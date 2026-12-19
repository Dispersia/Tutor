ALTER TABLE encounters ADD COLUMN enrage INTEGER NOT NULL DEFAULT 0;

CREATE TABLE away_haul (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  away_ms INTEGER NOT NULL DEFAULT 0,
  gained_json TEXT NOT NULL DEFAULT '{}',
  xp_json TEXT NOT NULL DEFAULT '{}',
  levelups_json TEXT NOT NULL DEFAULT '[]',
  events_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);

CREATE TABLE daily_counters (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  key TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, key)
);

CREATE TABLE commissions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  template_id TEXT NOT NULL,
  claimed_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE collection_entries (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  first_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, key)
);

CREATE TABLE workshop_upgrades (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  upgrade_id TEXT NOT NULL,
  bought_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, upgrade_id)
);

CREATE TABLE combat_misses (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL,
  missed_at INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, card_id)
);

CREATE INDEX idx_combat_misses_user ON combat_misses(user_id, missed_at);
