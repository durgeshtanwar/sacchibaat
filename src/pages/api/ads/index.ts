import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getBetterAuth } from '../../../lib/betterAuth';

async function requireAuth(request: Request) {
  const auth = getBetterAuth(new URL(request.url).origin);
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.email ? session.user : null;
}

export const POST: APIRoute = async ({ request }) => {
  const user = await requireAuth(request);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const e = env as any;
  const contentType = request.headers.get('content-type') || '';

  let title = '';
  let placement = 'article_after_headline';
  let deskSlug = 'all';
  let targetUrl = '';
  let htmlSnippet = '';
  let imageUrl = '';
  let sortOrder = 1;

  if (contentType.includes('multipart/form-data')) {
    const fd = await request.formData();
    title = String(fd.get('title') || 'New Ad').trim();
    placement = String(fd.get('placement') || 'article_after_headline').trim();
    deskSlug = String(fd.get('desk_slug') || 'all').trim();
    targetUrl = String(fd.get('target_url') || '').trim();
    htmlSnippet = String(fd.get('html_snippet') || '').trim();
    imageUrl = String(fd.get('image_url') || '').trim();
    sortOrder = Number(fd.get('sort_order') || 1);

    const file = fd.get('banner_file');
    if (file && typeof file === 'object' && 'arrayBuffer' in file && (file as File).size > 0) {
      const f = file as File;
      const now = new Date();
      const yyyy = String(now.getUTCFullYear());
      const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
      const safeName = f.name.replace(/[^a-zA-Z0-9._-]/g, '-');
      const key = `ads/${yyyy}/${mm}/${Date.now()}-${safeName}`;
      const buf = await f.arrayBuffer();
      await e.MEDIA.put(key, buf, {
        httpMetadata: { contentType: f.type || 'image/jpeg' },
      });
      const mediaId = `ad-media-${Date.now()}`;
      await e.DB.prepare(
        `INSERT INTO media (id, filename, mime_type, size, storage_key, status, created_at) VALUES (?, ?, ?, ?, ?, 'ready', ?)`
      )
        .bind(mediaId, safeName, f.type || 'image/jpeg', f.size, key, now.toISOString())
        .run();
      imageUrl = `/_emdash/api/media/file/${key}`;
    }
  } else {
    const body = await request.json();
    title = String(body.title || 'New Ad').trim();
    placement = String(body.placement || 'article_after_headline').trim();
    deskSlug = String(body.desk_slug || 'all').trim();
    targetUrl = String(body.target_url || '').trim();
    htmlSnippet = String(body.html_snippet || '').trim();
    imageUrl = String(body.image_url || '').trim();
    sortOrder = Number(body.sort_order || 1);
  }

  const id = `ad-${Date.now()}`;
  await e.DB.prepare(
    `INSERT INTO ad_slots (id, title, placement, image_url, target_url, html_snippet, desk_slug, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
  )
    .bind(id, title, placement, imageUrl, targetUrl, htmlSnippet, deskSlug, sortOrder)
    .run();

  return new Response(JSON.stringify({ ok: true, id, image_url: imageUrl }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const PATCH: APIRoute = async ({ request }) => {
  const user = await requireAuth(request);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  const { id, is_active } = await request.json();
  await (env as any).DB.prepare(`UPDATE ad_slots SET is_active = ? WHERE id = ?`)
    .bind(is_active ? 1 : 0, String(id))
    .run();
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const DELETE: APIRoute = async ({ request }) => {
  const user = await requireAuth(request);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  const { id } = await request.json();
  await (env as any).DB.prepare(`DELETE FROM ad_slots WHERE id = ?`).bind(String(id)).run();
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
