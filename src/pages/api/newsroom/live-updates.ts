import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';
import { ensureLiveBlogSchema, getLiveUpdates } from '../../../lib/liveUpdates';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textToSimpleHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br />')}</p>`)
    .join('');
}

export const GET: APIRoute = async ({ request, url }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const postId = String(url.searchParams.get('postId') || '').trim();
  if (!postId) return jsonResponse({ error: 'postId required' }, 400);

  const updates = await getLiveUpdates(postId, 100);
  return jsonResponse({ ok: true, updates });
};

export const POST: APIRoute = async ({ request }) => {
  const { auth, errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const e = env as any;
  await ensureLiveBlogSchema(e.DB);

  const body = await request.json();
  const postId = String(body.postId || '').trim();
  const title = String(body.title || '').trim();
  const rawBody = String(body.body || '').trim();
  const isPinned = body.is_pinned ? 1 : 0;

  if (!postId || !rawBody) {
    return jsonResponse({ error: 'postId and update text are required' }, 400);
  }

  const id = `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const bodyHtml = textToSimpleHtml(rawBody);
  const authorName = String(auth?.user?.name || auth?.email || 'Desk').trim();

  await e.DB.prepare(
    `INSERT INTO live_updates (id, post_id, title, body_html, author_name, is_pinned, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, postId, title, bodyHtml, authorName, isPinned, now)
    .run();

  await e.DB.prepare(`UPDATE ec_posts SET updated_at = ?, is_live = 1 WHERE id = ?`).bind(now, postId).run();

  return jsonResponse({
    ok: true,
    update: { id, post_id: postId, title, body_html: bodyHtml, author_name: authorName, is_pinned: isPinned, created_at: now },
  });
};

export const DELETE: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin', 'editor']);
  if (errorResponse) return errorResponse;

  const e = env as any;
  const body = await request.json();
  const id = String(body.id || '').trim();
  if (!id) return jsonResponse({ error: 'id required' }, 400);

  await e.DB.prepare(`DELETE FROM live_updates WHERE id = ?`).bind(id).run();
  return jsonResponse({ ok: true });
};
