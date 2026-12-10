-- Google AMP Web Stories module for TectraCMS (D-032)
CREATE TABLE IF NOT EXISTS web_stories (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  poster_url TEXT NOT NULL DEFAULT '',
  slides_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'published',
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_web_stories_status ON web_stories(status, published_at DESC);
