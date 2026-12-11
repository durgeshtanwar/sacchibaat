-- D-032: Multiple Authors & WordPress-Style User Roles
ALTER TABLE ba_user ADD COLUMN role TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE ba_user ADD COLUMN byline_id TEXT;
ALTER TABLE ec_posts ADD COLUMN author_user_id TEXT;

CREATE TABLE IF NOT EXISTS newsroom_author_profiles (
  byline_id TEXT PRIMARY KEY,
  designation TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  social_url TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_ec_posts_author_user ON ec_posts(author_user_id);
CREATE INDEX IF NOT EXISTS idx_ba_user_role ON ba_user(role);
