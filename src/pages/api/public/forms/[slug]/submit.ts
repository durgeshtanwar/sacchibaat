import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getPublicCorsHeaders } from '../../../../../config/cms.config';
import { getCmsFormBySlug } from '../../../../../lib/headlessCms';

export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: getPublicCorsHeaders(request.headers.get('origin')),
  });
};

export const POST: APIRoute = async ({ params, request, locals }) => {
  const headers = {
    'Content-Type': 'application/json',
    ...getPublicCorsHeaders(request.headers.get('origin')),
  };

  const slug = String(params.slug || '').trim();
  const form = await getCmsFormBySlug(slug, { includeWebhook: true });
  if (!form) {
    return new Response(JSON.stringify({ ok: false, error: 'Form not found' }), { status: 404, headers });
  }

  let rawBody: Record<string, any> = {};
  try {
    const ct = request.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      rawBody = await request.json();
    } else {
      const fd = await request.formData();
      fd.forEach((v, k) => {
        rawBody[k] = typeof v === 'string' ? v : '';
      });
    }
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid request body' }), { status: 400, headers });
  }

  // Honeypot anti-spam check (pretend success to bots without storing)
  if (form.honeypot_enabled && String(rawBody._hp || rawBody.website_url_hp || '').trim() !== '') {
    return new Response(JSON.stringify({ ok: true, message: form.success_message }), { status: 200, headers });
  }

  const sanitizedPayload: Record<string, string> = {};
  for (const field of form.fields) {
    const val = String(rawBody[field.name] ?? '').trim().slice(0, 2000);
    if (field.required && !val) {
      return new Response(
        JSON.stringify({ ok: false, error: `${field.label} is required.` }),
        { status: 400, headers }
      );
    }
    if (field.type === 'email' && val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      return new Response(
        JSON.stringify({ ok: false, error: `Invalid email format for ${field.label}.` }),
        { status: 400, headers }
      );
    }
    sanitizedPayload[field.name] = val;
  }

  const id = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const sourceUrl = String(rawBody._source_url || request.headers.get('referer') || '').slice(0, 500);
  const now = new Date().toISOString();

  try {
    await (env as any).DB.prepare(
      `INSERT INTO cms_form_submissions (id, form_id, payload_json, source_url, status, created_at)
       VALUES (?, ?, ?, ?, 'new', ?)`
    )
      .bind(id, form.id, JSON.stringify(sanitizedPayload), sourceUrl, now)
      .run();
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Submission storage unavailable' }), {
      status: 500,
      headers,
    });
  }

  if (form.webhook_url && form.webhook_url.startsWith('https://')) {
    const dispatch = fetch(form.webhook_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'cms.form.submitted',
        form: { id: form.id, slug: form.slug, title: form.title },
        submission: { id, source_url: sourceUrl, created_at: now, payload: sanitizedPayload },
      }),
    }).catch(() => {});

    const ctx = (locals as any)?.runtime?.ctx;
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(dispatch);
    } else {
      await dispatch;
    }
  }

  return new Response(JSON.stringify({ ok: true, id, message: form.success_message }), {
    status: 200,
    headers,
  });
};
