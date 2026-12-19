CREATE TABLE guild_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  fame INTEGER NOT NULL DEFAULT 0,
  flags_json TEXT NOT NULL DEFAULT '{}',
  last_digest_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE guild_rooms (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL,
  built INTEGER NOT NULL DEFAULT 0,
  tier INTEGER NOT NULL DEFAULT 1,
  layout_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, room_id)
);

CREATE TABLE heroes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  class_id TEXT NOT NULL,
  personality TEXT NOT NULL DEFAULT 'steady',
  palette TEXT NOT NULL DEFAULT 'amber',
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  hp INTEGER,
  recovery_ends_at INTEGER NOT NULL DEFAULT 0,
  talents_json TEXT NOT NULL DEFAULT '{}',
  offer_id TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  recruited_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_heroes_user ON heroes(user_id);
CREATE INDEX idx_heroes_offer ON heroes(user_id, offer_id);

CREATE TABLE hero_equipment (
  hero_id TEXT NOT NULL REFERENCES heroes(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  instance_id TEXT NOT NULL REFERENCES gear_instances(id) ON DELETE CASCADE,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (hero_id, slot)
);
CREATE INDEX idx_hero_equipment_user ON hero_equipment(user_id);

CREATE TABLE guild_quests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL DEFAULT 0,
  template_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL,
  difficulty INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER NOT NULL,
  purse INTEGER NOT NULL DEFAULT 0,
  party TEXT NOT NULL DEFAULT 'locals',
  hero_ids_json TEXT NOT NULL DEFAULT '[]',
  started_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  resolved_at INTEGER NOT NULL DEFAULT 0,
  result_json TEXT NOT NULL DEFAULT '{}',
  story_json TEXT NOT NULL DEFAULT '{}',
  notified_ends_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_guild_quests_user ON guild_quests(user_id, resolved_at);

CREATE TABLE boss_encounters (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  boss_id TEXT NOT NULL,
  contract TEXT NOT NULL DEFAULT 'standard',
  state_json TEXT NOT NULL DEFAULT '{}',
  history_json TEXT NOT NULL DEFAULT '[]',
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE guild_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_guild_log_user ON guild_log(user_id, seen_at);
