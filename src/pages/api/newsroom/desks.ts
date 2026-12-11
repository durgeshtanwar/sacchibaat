import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomAuth, requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';

export const GET: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const res = await (env as any).DB.prepare(
    `SELECT id, label AS name, slug, '' AS description FROM taxonomies WHERE name = 'category' ORDER BY sort_order ASC, label ASC`
  ).all();
  return jsonResponse({ ok: true, desks: res.results || [] });
};

export const POST: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const body = await request.json();
  const name = String(body.name || '').trim();
  const slug = String(body.slug || '').trim().toLowerCase().replace(/\s+/g, '-');
  const description = String(body.description || '').trim();
  if (!name || !slug) return jsonResponse({ error: 'Name and slug required' }, 400);

  const id = `desk-${slug}-${Date.now().toString(36)}`;
  await (env as any).DB.prepare(
    `INSERT INTO taxonomies (id, name, slug, label, locale, translation_group, sort_order) VALUES (?, 'category', ?, ?, 'hi', ?, 99)`
  )
    .bind(id, slug, name, id)
    .run();

  return jsonResponse({ ok: true, id });
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const { id } = await request.json();
  if (!id) return jsonResponse({ error: 'Missing id' }, 400);

  await (env as any).DB.prepare(`DELETE FROM content_taxonomies WHERE taxonomy_id = ?`).bind(String(id)).run();
  await (env as any).DB.prepare(`DELETE FROM taxonomies WHERE id = ?`).bind(String(id)).run();
  return jsonResponse({ ok: true });
};
