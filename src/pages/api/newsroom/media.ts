import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getBetterAuth } from '../../../lib/betterAuth';

async function requireAuth(request: Request) {
  try {
    const auth = getBetterAuth(new URL(request.url).origin);
    const session = await auth.api.getSession({ headers: request.headers });
    return session?.user?.email ? session.user : null;
  } catch {
    return null;
  }
}

export const GET: APIRoute = async ({ request, url }) => {
  const user = await requireAuth(request);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const e = env as any;
  const q = (url.searchParams.get('q') || '').trim();
  const limit = Math.min(Number(url.searchParams.get('limit') || 60), 120);
  const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);

  let sql = `SELECT id, filename, mime_type, size, alt, storage_key, created_at FROM media WHERE mime_type LIKE 'image/%'`;
  const binds: any[] = [];
  if (q) {
    sql += ` AND (filename LIKE ? OR storage_key LIKE ? OR alt LIKE ?)`;
    binds.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
  binds.push(limit, offset);

  const res = await e.DB.prepare(sql).bind(...binds).all();
  const items = (res?.results || []).map((r: any) => ({
    id: String(r.id),
    provider: 'local',
    src: `/_emdash/api/media/file/${r.storage_key}`,
    filename: String(r.filename || ''),
    mimeType: String(r.mime_type || 'image/webp'),
    size: Number(r.size || 0),
    alt: String(r.alt || r.filename || ''),
    storageKey: String(r.storage_key || ''),
    createdAt: String(r.created_at || ''),
  }));

  return new Response(JSON.stringify({ ok: true, items }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const POST: APIRoute = async ({ request }) => {
  const user = await requireAuth(request);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const e = env as any;
  const fd = await request.formData();
  const file = fd.get('file');
  const alt = String(fd.get('alt') || '').trim();

  if (!file || typeof file !== 'object' || !('arrayBuffer' in file)) {
    return new Response(JSON.stringify({ error: 'No image file provided' }), { status: 400 });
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
    `INSERT INTO media (id, filename, mime_type, size, alt, storage_key, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'ready', ?)`
  )
    .bind(id, safeName, f.type || 'image/webp', f.size, alt || safeName, key, now.toISOString())
    .run();

  return new Response(
    JSON.stringify({
      ok: true,
      media: {
        id,
        provider: 'local',
        src: `/_emdash/api/media/file/${key}`,
        filename: safeName,
        mimeType: f.type || 'image/webp',
        size: f.size,
        alt: alt || safeName,
        storageKey: key,
      },
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );
};

export const DELETE: APIRoute = async ({ request }) => {
  const user = await requireAuth(request);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const e = env as any;
  const { id } = await request.json();
  if (!id) return new Response(JSON.stringify({ error: 'Missing id' }), { status: 400 });

  const row = await e.DB.prepare(`SELECT storage_key FROM media WHERE id = ?`).bind(String(id)).first();
  if (row?.storage_key) {
    await e.MEDIA.delete(String(row.storage_key)).catch(() => {});
  }
  await e.DB.prepare(`DELETE FROM media WHERE id = ?`).bind(String(id)).run();

  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
