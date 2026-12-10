import { env } from 'cloudflare:workers';

export interface WebStorySlide {
  image_url: string;
  heading: string;
  text: string;
  cta_text?: string;
  cta_url?: string;
}

export interface WebStory {
  id: string;
  title: string;
  slug: string;
  poster_url: string;
  slides: WebStorySlide[];
  status: string;
  published_at: string;
  created_at: string;
  updated_at: string;
}

export async function ensureWebStoriesSchema(dbArg?: any): Promise<void> {
  const db = dbArg || (env as any)?.DB;
  if (!db) return;

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS web_stories (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        poster_url TEXT NOT NULL DEFAULT '',
        slides_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'published',
        published_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();

  await db
    .prepare(`CREATE INDEX IF NOT EXISTS idx_web_stories_status ON web_stories(status, published_at DESC)`)
    .run();
}

function parseSlides(raw: unknown): WebStorySlide[] {
  try {
    const arr = JSON.parse(String(raw || '[]'));
    if (!Array.isArray(arr)) return [];
    return arr
      .map((s: any) => ({
        image_url: String(s?.image_url || '').trim(),
        heading: String(s?.heading || '').trim(),
        text: String(s?.text || '').trim(),
        cta_text: String(s?.cta_text || '').trim(),
        cta_url: String(s?.cta_url || '').trim(),
      }))
      .filter((s) => s.image_url);
  } catch {
    return [];
  }
}

function mapStoryRow(row: any): WebStory {
  return {
    id: String(row.id),
    title: String(row.title || ''),
    slug: String(row.slug || ''),
    poster_url: String(row.poster_url || ''),
    slides: parseSlides(row.slides_json),
    status: String(row.status || 'published'),
    published_at: String(row.published_at || row.created_at || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

export async function getPublishedWebStories(limit = 24): Promise<WebStory[]> {
  const db = (env as any)?.DB;
  if (!db) return [];
  try {
    const res = await db
      .prepare(
        `SELECT id, title, slug, poster_url, slides_json, status, published_at, created_at, updated_at
         FROM web_stories
         WHERE status = 'published'
         ORDER BY COALESCE(published_at, created_at) DESC
         LIMIT ?`
      )
      .bind(limit)
      .all();
    return (res?.results || []).map(mapStoryRow);
  } catch {
    return [];
  }
}

export async function getWebStoryBySlug(slug: string): Promise<WebStory | null> {
  const db = (env as any)?.DB;
  if (!db || !slug) return null;
  try {
    const row = await db
      .prepare(
        `SELECT id, title, slug, poster_url, slides_json, status, published_at, created_at, updated_at
         FROM web_stories
         WHERE slug = ? AND status = 'published'
         LIMIT 1`
      )
      .bind(slug)
      .first();
    return row ? mapStoryRow(row) : null;
  } catch {
    return null;
  }
}

export async function getAllWebStoriesAdmin(limit = 50): Promise<WebStory[]> {
  const db = (env as any)?.DB;
  if (!db) return [];
  try {
    await ensureWebStoriesSchema(db);
    const res = await db
      .prepare(
        `SELECT id, title, slug, poster_url, slides_json, status, published_at, created_at, updated_at
         FROM web_stories
         ORDER BY COALESCE(published_at, created_at) DESC
         LIMIT ?`
      )
      .bind(limit)
      .all();
    return (res?.results || []).map(mapStoryRow);
  } catch {
    return [];
  }
}
