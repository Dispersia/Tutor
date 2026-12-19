-- Per-call LLM tokens and cost (docs/DESIGN.md §17), so a deck build can be
-- measured instead of estimated: `bun scripts/llm-usage.ts`.
CREATE TABLE IF NOT EXISTS llm_usage (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  model TEXT NOT NULL,
  label TEXT,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_llm_usage_at ON llm_usage(at);
CREATE INDEX IF NOT EXISTS idx_llm_usage_label ON llm_usage(label);
