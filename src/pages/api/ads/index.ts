import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';

async function uploadBannerFile(e: any, file: unknown): Promise<string> {
  if (!file || typeof file !== 'object' || !('arrayBuffer' in file) || (file as File).size <= 0) {
    return '';
  }
  const f = file as File;
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const safeName = f.name.replace(/[^a-zA-Z0-9._-]/g, '-');
  const key = `ads/${yyyy}/${mm}/${Date.now()}-${safeName}`;
  await e.MEDIA.put(key, await f.arrayBuffer(), {
    httpMetadata: { contentType: f.type || 'image/jpeg' },
  });
  await e.DB.prepare(
    `INSERT INTO media (id, filename, mime_type, size, storage_key, status, created_at) VALUES (?, ?, ?, ?, ?, 'ready', ?)`
  )
    .bind(`ad-media-${Date.now()}`, safeName, f.type || 'image/jpeg', f.size, key, now.toISOString())
    .run();
  return `/_emdash/api/media/file/${key}`;
}

async function parseAdPayload(e: any, request: Request) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const fd = await request.formData();
    const uploadedUrl = await uploadBannerFile(e, fd.get('banner_file'));
    return {
      id: String(fd.get('id') || '').trim(),
      title: String(fd.get('title') || 'New Ad').trim(),
      placement: String(fd.get('placement') || 'article_after_headline').trim(),
      deskSlug: String(fd.get('desk_slug') || 'all').trim(),
      targetUrl: String(fd.get('target_url') || '').trim(),
      htmlSnippet: String(fd.get('html_snippet') || '').trim(),
      imageUrl: uploadedUrl || String(fd.get('image_url') || '').trim(),
      sortOrder: Number(fd.get('sort_order') || 1),
      isActiveOnly: false,
    };
  }
  const body = await request.json();
  if (body.is_active !== undefined && body.title === undefined && body.placement === undefined) {
    return {
      id: String(body.id || '').trim(),
      is_active: body.is_active ? 1 : 0,
      isActiveOnly: true,
    };
  }
  return {
    id: String(body.id || '').trim(),
    title: String(body.title || 'New Ad').trim(),
    placement: String(body.placement || 'article_after_headline').trim(),
    deskSlug: String(body.desk_slug || 'all').trim(),
    targetUrl: String(body.target_url || '').trim(),
    htmlSnippet: String(body.html_snippet || '').trim(),
    imageUrl: String(body.image_url || '').trim(),
    sortOrder: Number(body.sort_order || 1),
    isActiveOnly: false,
  };
}

export const POST: APIRoute = async ({ request }) => {
  const { auth, errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const e = env as any;
  const data = await parseAdPayload(e, request);
  if (data.htmlSnippet && auth?.role !== 'admin') {
    return jsonResponse({ error: 'Forbidden: only admins can save raw HTML/script ad snippets' }, 403);
  }
  const id = `ad-${Date.now()}`;

  await e.DB.prepare(
    `INSERT INTO ad_slots (id, title, placement, image_url, target_url, html_snippet, desk_slug, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
  )
    .bind(id, data.title, data.placement, data.imageUrl, data.targetUrl, data.htmlSnippet, data.deskSlug, data.sortOrder)
    .run();

  return new Response(JSON.stringify({ ok: true, id, image_url: data.imageUrl }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const PATCH: APIRoute = async ({ request }) => {
  const { auth, errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const e = env as any;
  const data = await parseAdPayload(e, request);
  if (!data.id) return new Response(JSON.stringify({ error: 'Missing ad id' }), { status: 400 });
  if (!data.isActiveOnly && data.htmlSnippet && auth?.role !== 'admin') {
    return jsonResponse({ error: 'Forbidden: only admins can save raw HTML/script ad snippets' }, 403);
  }

  if (data.isActiveOnly) {
    await e.DB.prepare(`UPDATE ad_slots SET is_active = ? WHERE id = ?`)
      .bind(data.is_active, data.id)
      .run();
    return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
  }

  await e.DB.prepare(
    `UPDATE ad_slots
     SET title = ?, placement = ?, image_url = ?, target_url = ?, html_snippet = ?, desk_slug = ?, sort_order = ?
     WHERE id = ?`
  )
    .bind(data.title, data.placement, data.imageUrl, data.targetUrl, data.htmlSnippet, data.deskSlug, data.sortOrder, data.id)
    .run();

  return new Response(JSON.stringify({ ok: true, id: data.id, image_url: data.imageUrl }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;
  const { id } = await request.json();
  await (env as any).DB.prepare(`DELETE FROM ad_slots WHERE id = ?`).bind(String(id)).run();
  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
};
