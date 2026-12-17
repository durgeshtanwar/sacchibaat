-- Optimize hot D1 queries identified in 7d D1 insights for sacchi-baat-db
-- 1. Eliminates full-table scan in getActiveLiveArticles()
CREATE INDEX IF NOT EXISTS idx_ec_posts_live_status_del_upd
  ON ec_posts(is_live, status, deleted_at, updated_at DESC);

-- 2. Speeds up single-article lookups by slug
CREATE INDEX IF NOT EXISTS idx_ec_posts_slug_status_del
  ON ec_posts(slug, status, deleted_at);
