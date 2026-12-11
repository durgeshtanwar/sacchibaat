import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';
import { normalizeSlug, type CmsFieldType } from '../../../lib/headlessCms';

const VALID_FIELD_TYPES: CmsFieldType[] = ['text', 'email', 'tel', 'select', 'textarea', 'date'];

export const GET: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const res = await (env as any).DB.prepare(
      `SELECT f.id, f.slug, f.title, f.fields_json, f.submit_label, f.success_message, f.webhook_url, f.is_active, f.updated_at,
              (SELECT COUNT(*) FROM cms_form_submissions s WHERE s.form_id = f.id) AS submission_count
       FROM cms_forms f ORDER BY f.updated_at DESC`
    ).all();
    return jsonResponse({ ok: true, forms: res?.results || [] });
  } catch (err: any) {
    return jsonResponse({ ok: false, forms: [], error: err?.message || 'Query failed' }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const db = (env as any).DB;
    const id = String(body.id || '').trim() || `frm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const title = String(body.title || '').trim();
    const slug = normalizeSlug(String(body.slug || title));
    if (!title || !slug) {
      return jsonResponse({ error: 'Title and valid slug are required' }, 400);
    }

    const rawFields = Array.isArray(body.fields) ? body.fields : [];
    const fields = rawFields
      .filter((f: any) => f && f.name && f.label)
      .map((f: any) => ({
        name: normalizeSlug(String(f.name)).replace(/-/g, '_'),
        label: String(f.label).trim(),
        type: VALID_FIELD_TYPES.includes(f.type) ? f.type : 'text',
        required: Boolean(f.required),
        placeholder: String(f.placeholder || '').trim(),
        options: Array.isArray(f.options)
          ? f.options.map((o: any) => String(o).trim()).filter(Boolean)
          : [],
      }));

    const honeypot = body.honeypot !== false;
    const fieldsJson = JSON.stringify({ fields, honeypot });
    const submitLabel = String(body.submit_label || 'Submit').trim();
    const successMessage = String(body.success_message || 'Thank you! Your submission has been received.').trim();
    const webhookUrl = String(body.webhook_url || '').trim();
    const isActive = body.is_active === 0 ? 0 : 1;
    const now = new Date().toISOString();

    const existing = await db.prepare(`SELECT id FROM cms_forms WHERE id = ? LIMIT 1`).bind(id).first();
    if (existing) {
      await db
        .prepare(
          `UPDATE cms_forms
           SET slug = ?, title = ?, fields_json = ?, submit_label = ?, success_message = ?, webhook_url = ?, is_active = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(slug, title, fieldsJson, submitLabel, successMessage, webhookUrl, isActive, now, id)
        .run();
    } else {
      await db
        .prepare(
          `INSERT INTO cms_forms (id, slug, title, fields_json, submit_label, success_message, webhook_url, is_active, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(id, slug, title, fieldsJson, submitLabel, successMessage, webhookUrl, isActive, now)
        .run();
    }

    return jsonResponse({ ok: true, id, slug });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to save form' }, 500);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await request.json();
    if (!id) return jsonResponse({ error: 'Missing id' }, 400);
    const db = (env as any).DB;
    await db.prepare(`DELETE FROM cms_form_submissions WHERE form_id = ?`).bind(String(id)).run();
    await db.prepare(`DELETE FROM cms_forms WHERE id = ?`).bind(String(id)).run();
    return jsonResponse({ ok: true });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to delete form' }, 500);
  }
};
