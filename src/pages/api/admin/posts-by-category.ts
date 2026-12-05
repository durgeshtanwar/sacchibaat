import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getBetterAuth } from '../../../lib/betterAuth';

export const prerender = false;

export const GET: APIRoute = async ({ request, url }) => {
  try {
    const auth = getBetterAuth(url.origin);
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user?.email) {
      return new Response(JSON.stringify({ success: false, error: { message: 'Unauthorized' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  } catch {
    return new Response(JSON.stringify({ success: false, error: { message: 'Unauthorized' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const taxonomyId = (url.searchParams.get('taxonomyId') || '').trim();
  const status = (url.searchParams.get('status') || '').trim();
  const q = (url.searchParams.get('q') || '').trim();
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 25)));
  const page = Math.max(1, Number(url.searchParams.get('page') || 1));
  const offset = (page - 1) * limit;

  if (!taxonomyId) {
    return new Response(JSON.stringify({ success: false, error: { message: 'taxonomyId required' } }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const db = (env as any)?.DB;
    const where: string[] = ['ct.collection = ?', 'ct.taxonomy_id = ?', 'p.deleted_at IS NULL'];
    const binds: any[] = ['posts', taxonomyId];

    if (status && status !== 'all') {
      where.push('p.status = ?');
      binds.push(status);
    }
    if (q) {
      where.push('(p.title LIKE ? OR p.slug LIKE ?)');
      binds.push(`%${q}%`, `%${q}%`);
    }

    const whereSql = where.join(' AND ');
    const countRow = await db
      .prepare(
        `SELECT COUNT(DISTINCT p.id) AS total
         FROM ec_posts p
         JOIN content_taxonomies ct ON ct.entry_id = COALESCE(p.translation_group, p.id)
         WHERE ${whereSql}`
      )
      .bind(...binds)
      .first();

    const { results } = await db
      .prepare(
        `SELECT DISTINCT
           p.id, p.slug, p.status, p.locale, p.translation_group, p.author_id,
           p.created_at, p.updated_at, p.published_at, p.title, p.excerpt
         FROM ec_posts p
         JOIN content_taxonomies ct ON ct.entry_id = COALESCE(p.translation_group, p.id)
         WHERE ${whereSql}
         ORDER BY COALESCE(p.published_at, p.updated_at, p.created_at) DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...binds, limit, offset)
      .all();

    const items = (results ?? []).map((r: any) => ({
      id: r.id,
      slug: r.slug,
      status: r.status,
      locale: r.locale || 'hi',
      translationGroup: r.translation_group || r.id,
      authorId: r.author_id || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      publishedAt: r.published_at,
      data: {
        title: r.title || '',
        excerpt: r.excerpt || '',
      },
    }));

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          items,
          totalCount: Number(countRow?.total ?? items.length),
          page,
          limit,
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: { message: err?.message || 'Query failed' } }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
