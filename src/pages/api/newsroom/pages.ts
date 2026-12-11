import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';
import { normalizeSlug } from '../../../lib/headlessCms';

export const GET: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const res = await (env as any).DB.prepare(
      `SELECT id, slug, title, seo_title, seo_description, body_html, sections_json, status, updated_at
       FROM cms_pages ORDER BY updated_at DESC`
    ).all();
    return jsonResponse({ ok: true, pages: res?.results || [] });
  } catch (err: any) {
    return jsonResponse({ ok: false, pages: [], error: err?.message || 'Query failed' }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const db = (env as any).DB;
    const id = String(body.id || '').trim() || `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const title = String(body.title || '').trim();
    const slug = normalizeSlug(String(body.slug || title));
    if (!title || !slug) {
      return jsonResponse({ error: 'Title and valid slug are required' }, 400);
    }

    const seoTitle = String(body.seo_title || '').trim();
    const seoDescription = String(body.seo_description || '').trim();
    const bodyHtml = String(body.body_html || '');
    const sections = Array.isArray(body.sections) ? body.sections : [];
    const sectionsJson = JSON.stringify(
      sections
        .filter((s: any) => s && (s.kind === 'block' || s.kind === 'form') && s.slug)
        .map((s: any) => ({ kind: s.kind, slug: normalizeSlug(s.slug) }))
    );
    const status = body.status === 'draft' ? 'draft' : 'published';
    const now = new Date().toISOString();

    const existing = await db.prepare(`SELECT id FROM cms_pages WHERE id = ? LIMIT 1`).bind(id).first();
    if (existing) {
      await db
        .prepare(
          `UPDATE cms_pages
           SET slug = ?, title = ?, seo_title = ?, seo_description = ?, body_html = ?, sections_json = ?, status = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(slug, title, seoTitle, seoDescription, bodyHtml, sectionsJson, status, now, id)
        .run();
    } else {
      await db
        .prepare(
          `INSERT INTO cms_pages (id, slug, title, seo_title, seo_description, body_html, sections_json, status, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(id, slug, title, seoTitle, seoDescription, bodyHtml, sectionsJson, status, now)
        .run();
    }

    return jsonResponse({ ok: true, id, slug });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to save page' }, 500);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await request.json();
    if (!id) return jsonResponse({ error: 'Missing id' }, 400);
    await (env as any).DB.prepare(`DELETE FROM cms_pages WHERE id = ?`).bind(String(id)).run();
    return jsonResponse({ ok: true });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to delete page' }, 500);
  }
};
