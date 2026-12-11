import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomAuth, jsonResponse } from '../../../lib/newsroomAuth';
import { textToPortableText } from '../../../lib/portableText';
import { toHinglishSlug } from '../../../lib/hinglishSlug';
import { ensureLiveBlogSchema } from '../../../lib/liveUpdates';
import { ensureRolesAndAuthorsSchema } from '../../../lib/authors';

function slugify(input: string): string {
  return toHinglishSlug(input, 80);
}

function resolveRequestedStatus(raw: unknown, role: string): 'published' | 'draft' | 'pending' {
  const s = String(raw || '').trim().toLowerCase();
  if (role === 'contributor') {
    // Contributors cannot publish directly; 'published' is coerced to 'pending'
    if (s === 'draft') return 'draft';
    return 'pending';
  }
  if (s === 'draft') return 'draft';
  if (s === 'pending') return 'pending';
  return 'published';
}

export const GET: APIRoute = async ({ request, url }) => {
  const auth = await requireNewsroomAuth(request);
  if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  await ensureLiveBlogSchema(e.DB);
  await ensureRolesAndAuthorsSchema(e.DB);
  const q = (url.searchParams.get('q') || '').trim();
  const status = (url.searchParams.get('status') || '').trim();
  const desk = (url.searchParams.get('desk') || '').trim();
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 30), 1), 100);
  const page = Math.max(Number(url.searchParams.get('page') || 1), 1);
  const offset = (page - 1) * limit;

  let whereSql = status === 'trash' ? ` WHERE p.deleted_at IS NOT NULL` : ` WHERE p.deleted_at IS NULL`;
  const binds: any[] = [];
  if (q) {
    whereSql += ` AND (p.title LIKE ? OR p.slug LIKE ?)`;
    binds.push(`%${q}%`, `%${q}%`);
  }
  if (status && status !== 'all' && status !== 'trash') {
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
    SELECT p.id, p.title, p.slug, p.status, COALESCE(p.is_live, 0) AS is_live,
           p.published_at, p.created_at, p.deleted_at, p.author_user_id, p.primary_byline_id,
           b.display_name AS author_name,
           (SELECT t.slug FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
            WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category' LIMIT 1) AS desk_slug,
           (SELECT GROUP_CONCAT(t.label, ', ') FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
            WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category') AS desk_name,
           (SELECT GROUP_CONCAT(t.id, ',') FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
            WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category') AS desk_ids
    FROM ec_posts p
    LEFT JOIN _emdash_bylines b ON b.id = p.primary_byline_id
    ${whereSql}
    ORDER BY COALESCE(p.published_at, p.created_at) DESC LIMIT ? OFFSET ?
  `;

  const res = await e.DB.prepare(sql).bind(...binds, limit, offset).all();
  return jsonResponse({ ok: true, articles: res.results || [], total, page, totalPages });
};

export const POST: APIRoute = async ({ request }) => {
  const auth = await requireNewsroomAuth(request);
  if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  await ensureLiveBlogSchema(e.DB);
  await ensureRolesAndAuthorsSchema(e.DB);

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
  const status = resolveRequestedStatus(body.status, auth.role);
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
  const primaryBylineId = String(body.byline_id || auth.bylineId || '').trim() || null;

  await e.DB.prepare(
    `INSERT INTO ec_posts (id, title, slug, excerpt, content, featured_image, status, is_live, primary_byline_id, author_user_id, published_at, created_at, updated_at, locale)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'hi')`
  )
    .bind(id, title, slug, dek, portable, featuredImage, status, isLive, primaryBylineId, auth.id, publishedAt, now, now)
    .run();

  for (const deskId of deskIds) {
    await e.DB.prepare(
      `INSERT OR IGNORE INTO content_taxonomies (collection, entry_id, taxonomy_id, status) VALUES ('posts', ?, ?, ?)`
    )
      .bind(id, deskId, status)
      .run();
  }

  return jsonResponse({ ok: true, id, slug, status });
};

export const PATCH: APIRoute = async ({ request }) => {
  const auth = await requireNewsroomAuth(request);
  if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  await ensureLiveBlogSchema(e.DB);
  await ensureRolesAndAuthorsSchema(e.DB);

  const body = await request.json();
  const id = String(body.id || '').trim();
  if (!id) return jsonResponse({ error: 'Missing id' }, 400);

  const existing = await e.DB.prepare(
    `SELECT id, author_user_id, primary_byline_id, status, published_at, deleted_at FROM ec_posts WHERE id = ? LIMIT 1`
  )
    .bind(id)
    .first();
  if (!existing) return jsonResponse({ error: 'Article not found' }, 404);

  if ((auth.role === 'author' || auth.role === 'contributor') && String(existing.author_user_id || '') !== auth.id) {
    return jsonResponse({ error: 'Forbidden: आप केवल अपनी खबरों को संपादित कर सकते हैं।' }, 403);
  }

  const now = new Date().toISOString();

  // Restore from Trash
  if (body.action === 'restore') {
    await e.DB.prepare(`UPDATE ec_posts SET deleted_at = NULL, updated_at = ? WHERE id = ?`)
      .bind(now, id)
      .run();
    return jsonResponse({ ok: true, restored: true });
  }

  // Quick status toggle
  if (body.action === 'toggle_status') {
    if (auth.role === 'contributor' && body.status === 'published') {
      return jsonResponse({ error: 'Forbidden: Contributor सीधे प्रकाशित नहीं कर सकता।' }, 403);
    }
    const newStatus = resolveRequestedStatus(body.status, auth.role);
    const publishedAt = newStatus === 'published' ? now : null;
    await e.DB.prepare(
      `UPDATE ec_posts SET status = ?, published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`
    )
      .bind(newStatus, publishedAt, now, id)
      .run();
    return jsonResponse({ ok: true, status: newStatus });
  }

  // WordPress-style Quick Edit (metadata only, preserves content/excerpt/featured_image & original author_user_id)
  if (body.action === 'quick_edit') {
    const title = String(body.title || '').trim();
    if (!title) return jsonResponse({ error: 'शीर्षक आवश्यक है' }, 400);

    const rawSlug = String(body.slug || '').trim();
    const slug = rawSlug ? slugify(rawSlug) : slugify(title);
    const status = resolveRequestedStatus(body.status, auth.role);
    const isLive = body.is_live ? 1 : 0;
    const bylineId =
      body.byline_id !== undefined
        ? String(body.byline_id || '').trim() || null
        : existing.primary_byline_id || null;

    const rawDate = String(body.published_at || '').trim();
    let publishedAt: string | null = null;
    if (rawDate) {
      const parsed = new Date(rawDate);
      if (!Number.isNaN(parsed.getTime())) {
        publishedAt = parsed.toISOString();
      }
    }
    if (status === 'published' && !publishedAt) {
      publishedAt = existing.published_at || now;
    }

    if (publishedAt) {
      await e.DB.prepare(
        `UPDATE ec_posts SET title = ?, slug = ?, status = ?, is_live = ?, primary_byline_id = ?, published_at = ?, updated_at = ? WHERE id = ?`
      )
        .bind(title, slug, status, isLive, bylineId, publishedAt, now, id)
        .run();
    } else {
      await e.DB.prepare(
        `UPDATE ec_posts SET title = ?, slug = ?, status = ?, is_live = ?, primary_byline_id = ?, updated_at = ? WHERE id = ?`
      )
        .bind(title, slug, status, isLive, bylineId, now, id)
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

  // Full update (preserves original author_user_id and existing primary_byline_id unless explicitly changed)
  const title = String(body.title || '').trim();
  const rawSlug = String(body.slug || '').trim();
  const slug = rawSlug ? slugify(rawSlug) : slugify(title);
  const dek = String(body.dek || '').trim();
  const contentText = String(body.content || '').trim();
  const portable = JSON.stringify(textToPortableText(contentText));
  const status = resolveRequestedStatus(body.status, auth.role);
  const isLive = body.is_live ? 1 : 0;
  const bylineId =
    body.byline_id !== undefined
      ? String(body.byline_id || '').trim() || null
      : existing.primary_byline_id || null;

  const hasDeskUpdate = body.desk_ids !== undefined || body.desk_id !== undefined;
  const deskIds: string[] = Array.from(
    new Set(
      (Array.isArray(body.desk_ids) ? body.desk_ids : body.desk_id ? [body.desk_id] : [])
        .map((x: unknown) => String(x || '').trim())
        .filter(Boolean)
    )
  );
  const featuredImage = body.featured_image ? JSON.stringify(body.featured_image) : undefined;

  if (featuredImage !== undefined) {
    await e.DB.prepare(
      `UPDATE ec_posts SET title = ?, slug = ?, excerpt = ?, content = ?, featured_image = ?, status = ?, is_live = ?, primary_byline_id = ?,
       published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END,
       updated_at = ? WHERE id = ?`
    )
      .bind(title, slug, dek, portable, featuredImage, status, isLive, bylineId, status, now, now, id)
      .run();
  } else {
    await e.DB.prepare(
      `UPDATE ec_posts SET title = ?, slug = ?, excerpt = ?, content = ?, status = ?, is_live = ?, primary_byline_id = ?,
       published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END,
       updated_at = ? WHERE id = ?`
    )
      .bind(title, slug, dek, portable, status, isLive, bylineId, status, now, now, id)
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

  return jsonResponse({ ok: true, id, slug, status });
};

export const DELETE: APIRoute = async ({ request }) => {
  const auth = await requireNewsroomAuth(request);
  if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  await ensureRolesAndAuthorsSchema(e.DB);

  const { id, permanent } = await request.json();
  if (!id) return jsonResponse({ error: 'Missing id' }, 400);

  const existing = await e.DB.prepare(
    `SELECT id, author_user_id, deleted_at FROM ec_posts WHERE id = ? LIMIT 1`
  )
    .bind(String(id))
    .first();
  if (!existing) return jsonResponse({ error: 'Article not found' }, 404);

  if ((auth.role === 'author' || auth.role === 'contributor') && String(existing.author_user_id || '') !== auth.id) {
    return jsonResponse({ error: 'Forbidden: आप केवल अपनी खबरों को हटा सकते हैं।' }, 403);
  }

  if (permanent) {
    await e.DB.prepare(`DELETE FROM content_taxonomies WHERE collection = 'posts' AND entry_id = ?`)
      .bind(String(id))
      .run();
    try {
      await e.DB.prepare(`DELETE FROM live_updates WHERE post_id = ?`).bind(String(id)).run();
    } catch {}
    await e.DB.prepare(`DELETE FROM ec_posts WHERE id = ?`).bind(String(id)).run();
    return jsonResponse({ ok: true, permanent: true });
  }

  const now = new Date().toISOString();
  await e.DB.prepare(`UPDATE ec_posts SET deleted_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, String(id))
    .run();

  return jsonResponse({ ok: true, trashed: true });
};
