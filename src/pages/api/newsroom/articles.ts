import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomAuth, jsonResponse } from '../../../lib/newsroomAuth';
import { textToPortableText } from '../../../lib/portableText';
import { toHinglishSlug } from '../../../lib/hinglishSlug';
import { ensureLiveBlogSchema } from '../../../lib/liveUpdates';

function slugify(input: string): string {
  return toHinglishSlug(input, 80);
}

export const GET: APIRoute = async ({ request, url }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  await ensureLiveBlogSchema(e.DB);
  const q = (url.searchParams.get('q') || '').trim();
  const status = (url.searchParams.get('status') || '').trim();
  const desk = (url.searchParams.get('desk') || '').trim();
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 30), 1), 100);
  const page = Math.max(Number(url.searchParams.get('page') || 1), 1);
  const offset = (page - 1) * limit;

  let whereSql = ` WHERE p.deleted_at IS NULL`;
  const binds: any[] = [];
  if (q) {
    whereSql += ` AND (p.title LIKE ? OR p.slug LIKE ?)`;
    binds.push(`%${q}%`, `%${q}%`);
  }
  if (status && status !== 'all') {
    whereSql += ` AND p.status = ?`;
    binds.push(status);
  }
  if (desk && desk !== 'all') {
    whereSql += ` AND EXISTS (SELECT 1 FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category' AND t.slug = ?)`;
    binds.push(desk);
  }

  const countRow = await e.DB.prepare(`SELECT COUNT(*) AS total FROM ec_posts p ${whereSql}`).bind(...binds).first();
  const total = Number(countRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const sql = `
    SELECT p.id, p.title, p.slug, p.status, COALESCE(p.is_live, 0) AS is_live, p.published_at, p.created_at,
           (SELECT t.slug FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
            WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category' LIMIT 1) AS desk_slug,
           (SELECT GROUP_CONCAT(t.label, ', ') FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
            WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category') AS desk_name,
           (SELECT GROUP_CONCAT(t.id, ',') FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
            WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category') AS desk_ids
    FROM ec_posts p
    ${whereSql}
    ORDER BY COALESCE(p.published_at, p.created_at) DESC LIMIT ? OFFSET ?
  `;

  const res = await e.DB.prepare(sql).bind(...binds, limit, offset).all();
  return jsonResponse({ ok: true, articles: res.results || [], total, page, totalPages });
};

export const POST: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  const body = await request.json();
  const title = String(body.title || '').trim();
  if (!title) return jsonResponse({ error: 'शीर्षक आवश्यक है' }, 400);

  const now = new Date().toISOString();
  const id = `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const rawSlug = String(body.slug || '').trim();
  const slug = rawSlug ? slugify(rawSlug) : slugify(title);
  const dek = String(body.dek || '').trim();
  const contentText = String(body.content || '').trim();
  const portable = JSON.stringify(textToPortableText(contentText));
  const status = body.status === 'draft' ? 'draft' : 'published';
  const isLive = body.is_live ? 1 : 0;
  const deskIds: string[] = Array.from(
    new Set(
      (Array.isArray(body.desk_ids) ? body.desk_ids : body.desk_id ? [body.desk_id] : [])
        .map((x: unknown) => String(x || '').trim())
        .filter(Boolean)
    )
  );
  const featuredImage = body.featured_image ? JSON.stringify(body.featured_image) : null;
  const publishedAt = status === 'published' ? now : null;

  await ensureLiveBlogSchema(e.DB);
  await e.DB.prepare(
    `INSERT INTO ec_posts (id, title, slug, excerpt, content, featured_image, status, is_live, published_at, created_at, updated_at, locale)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'hi')`
  )
    .bind(id, title, slug, dek, portable, featuredImage, status, isLive, publishedAt, now, now)
    .run();

  for (const deskId of deskIds) {
    await e.DB.prepare(
      `INSERT OR IGNORE INTO content_taxonomies (collection, entry_id, taxonomy_id, status) VALUES ('posts', ?, ?, ?)`
    )
      .bind(id, deskId, status)
      .run();
  }

  return jsonResponse({ ok: true, id, slug });
};

export const PATCH: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  const body = await request.json();
  const id = String(body.id || '').trim();
  if (!id) return jsonResponse({ error: 'Missing id' }, 400);

  const now = new Date().toISOString();

  // Quick status toggle
  if (body.action === 'toggle_status') {
    const newStatus = body.status === 'published' ? 'published' : 'draft';
    const publishedAt = newStatus === 'published' ? now : null;
    await e.DB.prepare(
      `UPDATE ec_posts SET status = ?, published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`
    )
      .bind(newStatus, publishedAt, now, id)
      .run();
    return jsonResponse({ ok: true, status: newStatus });
  }

  // WordPress-style Quick Edit (metadata only, preserves content/excerpt/featured_image)
  if (body.action === 'quick_edit') {
    const title = String(body.title || '').trim();
    if (!title) return jsonResponse({ error: 'शीर्षक आवश्यक है' }, 400);

    const rawSlug = String(body.slug || '').trim();
    const slug = rawSlug ? slugify(rawSlug) : slugify(title);
    const status = body.status === 'draft' ? 'draft' : 'published';
    const isLive = body.is_live ? 1 : 0;
    const rawDate = String(body.published_at || '').trim();
    let publishedAt: string | null = null;
    if (rawDate) {
      const parsed = new Date(rawDate);
      if (!Number.isNaN(parsed.getTime())) {
        publishedAt = parsed.toISOString();
      }
    }
    if (status === 'published' && !publishedAt) {
      publishedAt = now;
    }

    await ensureLiveBlogSchema(e.DB);
    if (publishedAt) {
      await e.DB.prepare(
        `UPDATE ec_posts SET title = ?, slug = ?, status = ?, is_live = ?, published_at = ?, updated_at = ? WHERE id = ?`
      )
        .bind(title, slug, status, isLive, publishedAt, now, id)
        .run();
    } else {
      await e.DB.prepare(
        `UPDATE ec_posts SET title = ?, slug = ?, status = ?, is_live = ?, updated_at = ? WHERE id = ?`
      )
        .bind(title, slug, status, isLive, now, id)
        .run();
    }

    if (Array.isArray(body.desk_ids)) {
      const deskIds: string[] = Array.from(
        new Set(body.desk_ids.map((x: unknown) => String(x || '').trim()).filter(Boolean))
      );
      await e.DB.prepare(
        `DELETE FROM content_taxonomies WHERE collection = 'posts' AND entry_id = ? AND taxonomy_id IN (SELECT id FROM taxonomies WHERE name = 'category')`
      )
        .bind(id)
        .run();
      for (const deskId of deskIds) {
        await e.DB.prepare(
          `INSERT OR IGNORE INTO content_taxonomies (collection, entry_id, taxonomy_id, status) VALUES ('posts', ?, ?, ?)`
        )
          .bind(id, deskId, status)
          .run();
      }
    }

    return jsonResponse({ ok: true, id, slug, title, status, is_live: isLive });
  }

  // Full update
  const title = String(body.title || '').trim();
  const rawSlug = String(body.slug || '').trim();
  const slug = rawSlug ? slugify(rawSlug) : slugify(title);
  const dek = String(body.dek || '').trim();
  const contentText = String(body.content || '').trim();
  const portable = JSON.stringify(textToPortableText(contentText));
  const status = body.status === 'draft' ? 'draft' : 'published';
  const isLive = body.is_live ? 1 : 0;
  const hasDeskUpdate = body.desk_ids !== undefined || body.desk_id !== undefined;
  const deskIds: string[] = Array.from(
    new Set(
      (Array.isArray(body.desk_ids) ? body.desk_ids : body.desk_id ? [body.desk_id] : [])
        .map((x: unknown) => String(x || '').trim())
        .filter(Boolean)
    )
  );
  const featuredImage = body.featured_image ? JSON.stringify(body.featured_image) : undefined;

  await ensureLiveBlogSchema(e.DB);
  if (featuredImage !== undefined) {
    await e.DB.prepare(
      `UPDATE ec_posts SET title = ?, slug = ?, excerpt = ?, content = ?, featured_image = ?, status = ?, is_live = ?,
       published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END,
       updated_at = ? WHERE id = ?`
    )
      .bind(title, slug, dek, portable, featuredImage, status, isLive, status, now, now, id)
      .run();
  } else {
    await e.DB.prepare(
      `UPDATE ec_posts SET title = ?, slug = ?, excerpt = ?, content = ?, status = ?, is_live = ?,
       published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END,
       updated_at = ? WHERE id = ?`
    )
      .bind(title, slug, dek, portable, status, isLive, status, now, now, id)
      .run();
  }

  if (hasDeskUpdate) {
    await e.DB.prepare(
      `DELETE FROM content_taxonomies WHERE collection = 'posts' AND entry_id = ? AND taxonomy_id IN (SELECT id FROM taxonomies WHERE name = 'category')`
    )
      .bind(id)
      .run();
    for (const deskId of deskIds) {
      await e.DB.prepare(
        `INSERT OR IGNORE INTO content_taxonomies (collection, entry_id, taxonomy_id, status) VALUES ('posts', ?, ?, ?)`
      )
        .bind(id, deskId, status)
        .run();
    }
  }

  return jsonResponse({ ok: true, id, slug });
};

export const DELETE: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const { id } = await request.json();
  if (!id) return jsonResponse({ error: 'Missing id' }, 400);

  const now = new Date().toISOString();
  await (env as any).DB.prepare(`UPDATE ec_posts SET deleted_at = ? WHERE id = ?`)
    .bind(now, String(id))
    .run();

  return jsonResponse({ ok: true });
};
