import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';
import { toHinglishSlug } from '../../../lib/hinglishSlug';
import { ensureWebStoriesSchema, getAllWebStoriesAdmin } from '../../../lib/webStories';

export const GET: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const stories = await getAllWebStoriesAdmin(100);
  return jsonResponse({ ok: true, stories });
};

export const POST: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const e = env as any;
  await ensureWebStoriesSchema(e.DB);

  const body = await request.json();
  const title = String(body.title || '').trim();
  const rawSlug = String(body.slug || '').trim();
  const slug = toHinglishSlug(rawSlug || title, 80) || `story-${Date.now()}`;
  const posterUrl = String(body.poster_url || '').trim();
  const slides = Array.isArray(body.slides) ? body.slides : [];
  const status = body.status === 'draft' ? 'draft' : 'published';

  if (!title || !slides.length) {
    return jsonResponse({ error: 'Title and at least 1 slide with an image are required' }, 400);
  }

  const finalPoster = posterUrl || String(slides[0]?.image_url || '').trim();
  const now = new Date().toISOString();
  const id = String(body.id || '').trim() || `story-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const publishedAt = status === 'published' ? now : null;

  await e.DB.prepare(
    `INSERT INTO web_stories (id, title, slug, poster_url, slides_json, status, published_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       slug = excluded.slug,
       poster_url = excluded.poster_url,
       slides_json = excluded.slides_json,
       status = excluded.status,
       published_at = COALESCE(web_stories.published_at, excluded.published_at),
       updated_at = excluded.updated_at`
  )
    .bind(id, title, slug, finalPoster, JSON.stringify(slides), status, publishedAt, now, now)
    .run();

  return jsonResponse({ ok: true, id, slug });
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const e = env as any;
  const body = await request.json();
  const id = String(body.id || '').trim();
  if (!id) return jsonResponse({ error: 'Missing id' }, 400);

  await e.DB.prepare(`DELETE FROM web_stories WHERE id = ?`).bind(id).run();
  return jsonResponse({ ok: true });
};
