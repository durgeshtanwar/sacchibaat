-- First-party Visitor Counter & Advertiser Media Kit (D-030)
CREATE TABLE IF NOT EXISTS traffic_daily (
  date TEXT PRIMARY KEY,
  pageviews INTEGER NOT NULL DEFAULT 0,
  unique_visitors INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS traffic_daily_uniques (
  date TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  PRIMARY KEY (date, visitor_hash)
);

ALTER TABLE ec_posts ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE newsroom_settings ADD COLUMN show_public_visitor_counter INTEGER NOT NULL DEFAULT 0;
ALTER TABLE newsroom_settings ADD COLUMN show_article_view_counts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE newsroom_settings ADD COLUMN public_min_views_threshold INTEGER NOT NULL DEFAULT 10000;
ALTER TABLE newsroom_settings ADD COLUMN historical_views_offset INTEGER NOT NULL DEFAULT 0;
ALTER TABLE newsroom_settings ADD COLUMN ad_booking_whatsapp TEXT NOT NULL DEFAULT '';
