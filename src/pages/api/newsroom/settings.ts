import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomAuth, jsonResponse } from '../../../lib/newsroomAuth';

export const POST: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  const body = await request.json();
  const now = new Date().toISOString();

  if (body.type === 'page') {
    const slug = String(body.slug || '').trim();
    const title = String(body.title || '').trim();
    const pageBody = String(body.body || '').trim();
    if (!slug || !title) return jsonResponse({ error: 'Slug and title required' }, 400);
    await e.DB.prepare(
      `INSERT INTO newsroom_pages (slug, title, body, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET title = excluded.title, body = excluded.body, updated_at = excluded.updated_at`
    )
      .bind(slug, title, pageBody, now)
      .run();
    return jsonResponse({ ok: true });
  }

  await e.DB.prepare(
    `INSERT INTO newsroom_settings (
       id, site_name, tagline, edition_label, location_label,
       breaking_enabled, breaking_label, contact_email, contact_phone,
       office_address, footer_about, copyright_text, updated_at
     ) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       site_name = excluded.site_name,
       tagline = excluded.tagline,
       edition_label = excluded.edition_label,
       location_label = excluded.location_label,
       breaking_enabled = excluded.breaking_enabled,
       breaking_label = excluded.breaking_label,
       contact_email = excluded.contact_email,
       contact_phone = excluded.contact_phone,
       office_address = excluded.office_address,
       footer_about = excluded.footer_about,
       copyright_text = excluded.copyright_text,
       updated_at = excluded.updated_at`
  )
    .bind(
      String(body.site_name || '').trim(),
      String(body.tagline || '').trim(),
      String(body.edition_label || '').trim(),
      String(body.location_label || '').trim(),
      body.breaking_enabled ? 1 : 0,
      String(body.breaking_label || 'ब्रेकिंग न्यूज़').trim(),
      String(body.contact_email || '').trim(),
      String(body.contact_phone || '').trim(),
      String(body.office_address || '').trim(),
      String(body.footer_about || '').trim(),
      String(body.copyright_text || '').trim(),
      now
    )
    .run();

  return jsonResponse({ ok: true });
};
