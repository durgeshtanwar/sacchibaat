import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomAuth, jsonResponse } from '../../../lib/newsroomAuth';

export const POST: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const e = env as any;
  const fd = await request.formData();
  const file = fd.get('file');
  const alt = String(fd.get('alt') || '').trim();

  if (!file || typeof file !== 'object' || !('arrayBuffer' in file)) {
    return jsonResponse({ error: 'No image file provided' }, 400);
  }

  const f = file as File;
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const safeName = f.name.replace(/[^a-zA-Z0-9._-]/g, '-');
  const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const key = `news/${yyyy}/${mm}/${Date.now()}-${safeName}`;

  await e.MEDIA.put(key, await f.arrayBuffer(), {
    httpMetadata: { contentType: f.type || 'image/webp' },
  });

  await e.DB.prepare(
    `INSERT INTO media (id, filename, mime_type, size, storage_key, status, created_at) VALUES (?, ?, ?, ?, ?, 'ready', ?)`
  )
    .bind(id, safeName, f.type || 'image/webp', f.size, key, now.toISOString())
    .run();

  const src = `/_emdash/api/media/file/${key}`;
  const featuredImageObj = {
    id,
    provider: 'local',
    src,
    filename: safeName,
    mimeType: f.type || 'image/webp',
    alt: alt || safeName,
    storageKey: key,
  };

  return jsonResponse({ ok: true, media: featuredImageObj });
};
