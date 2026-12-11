-- Batch 1 Hardening: D1 Performance Indexes & Self-Contained Core Tables
CREATE TABLE IF NOT EXISTS ad_slots (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  placement TEXT NOT NULL,
  image_url TEXT DEFAULT '',
  target_url TEXT DEFAULT '',
  html_snippet TEXT DEFAULT '',
  desk_slug TEXT DEFAULT 'all',
  is_active INTEGER DEFAULT 1,
  sort_order INTEGER DEFAULT 0,
  starts_at TEXT DEFAULT NULL,
  ends_at TEXT DEFAULT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS social_links (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  label TEXT NOT NULL,
  url TEXT NOT NULL,
  show_header INTEGER DEFAULT 1,
  show_footer INTEGER DEFAULT 1,
  is_active INTEGER DEFAULT 1,
  sort_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ad_slots_active_placement ON ad_slots(is_active, placement, sort_order);
CREATE INDEX IF NOT EXISTS idx_social_links_active_order ON social_links(is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_ec_posts_status_pub ON ec_posts(status, deleted_at, published_at DESC);
