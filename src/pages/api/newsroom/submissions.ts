import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';
import { safeJsonParse } from '../../../lib/headlessCms';

const VALID_STATUSES = ['new', 'contacted', 'archived'];

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const GET: APIRoute = async ({ request, url }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const db = (env as any).DB;
    const formId = (url.searchParams.get('formId') || '').trim();
    const format = (url.searchParams.get('format') || 'json').trim().toLowerCase();

    let sql = `SELECT s.id, s.form_id, f.title AS form_title, f.slug AS form_slug, s.payload_json, s.source_url, s.status, s.created_at
               FROM cms_form_submissions s
               LEFT JOIN cms_forms f ON f.id = s.form_id`;
    const binds: any[] = [];
    if (formId) {
      sql += ` WHERE s.form_id = ?`;
      binds.push(formId);
    }
    sql += ` ORDER BY s.created_at DESC LIMIT 500`;

    const res = await db.prepare(sql).bind(...binds).all();
    const rows = res?.results || [];

    if (format === 'csv') {
      const payloadKeys = new Set<string>();
      const parsed = rows.map((r: any) => {
        const p = safeJsonParse<Record<string, any>>(r.payload_json, {});
        Object.keys(p).forEach((k) => payloadKeys.add(k));
        return { ...r, payload: p };
      });
      const dynKeys = Array.from(payloadKeys);
      const headers = ['id', 'form_slug', 'status', 'source_url', 'created_at', ...dynKeys];
      const lines = [headers.map(csvEscape).join(',')];
      for (const r of parsed) {
        lines.push(
          [
            r.id,
            r.form_slug || r.form_id,
            r.status,
            r.source_url,
            r.created_at,
            ...dynKeys.map((k) => r.payload[k] ?? ''),
          ]
            .map(csvEscape)
            .join(',')
        );
      }
      return new Response(lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="form-submissions-${Date.now()}.csv"`,
        },
      });
    }

    return jsonResponse({ ok: true, submissions: rows });
  } catch (err: any) {
    return jsonResponse({ ok: false, submissions: [], error: err?.message || 'Query failed' }, 500);
  }
};

export const PATCH: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    const status = String(body.status || '').trim();
    if (!id || !VALID_STATUSES.includes(status)) {
      return jsonResponse({ error: 'Valid id and status (new|contacted|archived) required' }, 400);
    }
    await (env as any).DB.prepare(`UPDATE cms_form_submissions SET status = ? WHERE id = ?`)
      .bind(status, id)
      .run();
    return jsonResponse({ ok: true });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to update submission' }, 500);
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await request.json();
    if (!id) return jsonResponse({ error: 'Missing id' }, 400);
    await (env as any).DB.prepare(`DELETE FROM cms_form_submissions WHERE id = ?`).bind(String(id)).run();
    return jsonResponse({ ok: true });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to delete submission' }, 500);
  }
};
