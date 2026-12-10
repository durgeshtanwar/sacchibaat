import { env } from 'cloudflare:workers';

export interface LiveUpdateItem {
  id: string;
  post_id: string;
  title: string;
  body_html: string;
  author_name: string;
  is_pinned: number;
  created_at: string;
}

export interface ActiveLiveArticle {
  id: string;
  title: string;
  slug: string;
  year: string;
  month: string;
  day: string;
}

export async function ensureLiveBlogSchema(dbArg?: any): Promise<void> {
  const db = dbArg || (env as any)?.DB;
  if (!db) return;

  try {
    await db.prepare(`ALTER TABLE ec_posts ADD COLUMN is_live INTEGER NOT NULL DEFAULT 0`).run();
  } catch {
    // column already exists
  }

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS live_updates (
        id TEXT PRIMARY KEY,
        post_id TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        body_html TEXT NOT NULL,
        author_name TEXT NOT NULL DEFAULT '',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();

  await db
    .prepare(`CREATE INDEX IF NOT EXISTS idx_live_updates_post ON live_updates(post_id, created_at DESC)`)
    .run();
}

export async function isPostLive(postId: string): Promise<boolean> {
  const db = (env as any)?.DB;
  if (!db || !postId) return false;
  try {
    const row = await db.prepare(`SELECT is_live FROM ec_posts WHERE id = ? LIMIT 1`).bind(postId).first();
    return Number(row?.is_live ?? 0) === 1;
  } catch {
    return false;
  }
}

export async function getLiveUpdates(postId: string, limit = 100): Promise<LiveUpdateItem[]> {
  const db = (env as any)?.DB;
  if (!db || !postId) return [];
  try {
    const res = await db
      .prepare(
        `SELECT id, post_id, title, body_html, author_name, is_pinned, created_at
         FROM live_updates
         WHERE post_id = ?
         ORDER BY is_pinned DESC, created_at DESC
         LIMIT ?`
      )
      .bind(postId, limit)
      .all();
    return (res?.results || []).map((r: any) => ({
      id: String(r.id),
      post_id: String(r.post_id),
      title: String(r.title || ''),
      body_html: String(r.body_html || ''),
      author_name: String(r.author_name || ''),
      is_pinned: Number(r.is_pinned ?? 0),
      created_at: String(r.created_at || ''),
    }));
  } catch {
    return [];
  }
}

export async function getActiveLiveArticles(limit = 3): Promise<ActiveLiveArticle[]> {
  const db = (env as any)?.DB;
  if (!db) return [];
  try {
    const res = await db
      .prepare(
        `SELECT id, title, slug, COALESCE(published_at, created_at) AS pub
         FROM ec_posts
         WHERE is_live = 1 AND status = 'published' AND deleted_at IS NULL
         ORDER BY updated_at DESC
         LIMIT ?`
      )
      .bind(limit)
      .all();
    return (res?.results || []).map((r: any) => {
      const dt = new Date(String(r.pub || Date.now()));
      const year = String(dt.getUTCFullYear());
      const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const day = String(dt.getUTCDate()).padStart(2, '0');
      return {
        id: String(r.id),
        title: String(r.title || ''),
        slug: String(r.slug || ''),
        year,
        month,
        day,
      };
    });
  } catch {
    return [];
  }
}
