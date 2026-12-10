-- White-labeled Google Site Kit configuration & cached analytics (D-028)
CREATE TABLE IF NOT EXISTS google_kit_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  gsc_verification_code TEXT NOT NULL DEFAULT '',
  gsc_site_url TEXT NOT NULL DEFAULT '',
  ga4_measurement_id TEXT NOT NULL DEFAULT '',
  ga4_property_id TEXT NOT NULL DEFAULT '',
  adsense_publisher_id TEXT NOT NULL DEFAULT '',
  adsense_auto_ads INTEGER NOT NULL DEFAULT 0,
  ads_txt_content TEXT NOT NULL DEFAULT '',
  connected_email TEXT NOT NULL DEFAULT '',
  access_token TEXT NOT NULL DEFAULT '',
  refresh_token TEXT NOT NULL DEFAULT '',
  token_expires_at INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS google_kit_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
