-- Live Blog / Continuous Updates module for TectraCMS (D-031)
ALTER TABLE ec_posts ADD COLUMN is_live INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS live_updates (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_live_updates_post ON live_updates(post_id, created_at DESC);
