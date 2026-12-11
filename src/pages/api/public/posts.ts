import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getPublicCorsHeaders } from '../../../config/cms.config';

export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: getPublicCorsHeaders(request.headers.get('origin')),
  });
};

export const GET: APIRoute = async ({ url, request }) => {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=60, s-maxage=300',
    ...getPublicCorsHeaders(request.headers.get('origin')),
  };

  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 12), 1), 50);
  const page = Math.max(Number(url.searchParams.get('page') || 1), 1);
  const offset = (page - 1) * limit;
  const category = String(url.searchParams.get('category') || '').trim();

  try {
    const db = (env as any).DB;
    const binds: any[] = [];
    let sql = `SELECT DISTINCT p.id, p.slug, p.title, p.excerpt, p.published_at, p.featured_image
               FROM ec_posts p`;

    if (category) {
      sql += ` JOIN content_taxonomies ct ON ct.entry_id = COALESCE(p.translation_group, p.id) AND ct.collection = 'posts'
               JOIN taxonomies t ON t.id = ct.taxonomy_id AND t.slug = ?`;
      binds.push(category);
    }

    sql += ` WHERE p.status = 'published' AND p.deleted_at IS NULL
             ORDER BY COALESCE(p.published_at, p.updated_at, p.created_at) DESC
             LIMIT ? OFFSET ?`;
    binds.push(limit, offset);

    const res = await db.prepare(sql).bind(...binds).all();
    return new Response(JSON.stringify({ ok: true, page, limit, posts: res?.results || [] }), {
      status: 200,
      headers,
    });
  } catch {
    return new Response(JSON.stringify({ ok: true, page, limit, posts: [] }), { status: 200, headers });
  }
};
