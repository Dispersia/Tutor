CREATE TABLE guild_map (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  map_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

DROP TABLE IF EXISTS guild_rooms;
