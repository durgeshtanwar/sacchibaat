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
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const fd = await request.formData();
  const platform = String(fd.get('platform') || 'youtube').trim();
  const label = String(fd.get('label') || platform).trim();
  const url = String(fd.get('url') || '').trim();
  const showHeader = fd.get('show_header') ? 1 : 0;
  const showFooter = fd.get('show_footer') ? 1 : 0;
  const sortOrder = Number(fd.get('sort_order') || 1);

  if (!url) {
    return new Response(JSON.stringify({ error: 'URL is required' }), { status: 400 });
  }

  const id = `soc-${Date.now()}`;
  await (env as any).DB.prepare(
    `INSERT INTO social_links (id, platform, label, url, show_header, show_footer, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  )
    .bind(id, platform, label, url, showHeader, showFooter, sortOrder)
    .run();

  return new Response(JSON.stringify({ ok: true, id }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const PATCH: APIRoute = async ({ request }) => {
  const user = await requireAuth(request);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const body = await request.json();
  const id = String(body.id || '');
  if (!id) return new Response(JSON.stringify({ error: 'Missing id' }), { status: 400 });

  if ('is_active' in body) {
    await (env as any).DB.prepare(`UPDATE social_links SET is_active = ? WHERE id = ?`)
      .bind(body.is_active ? 1 : 0, id)
      .run();
  }
  if ('show_header' in body) {
    await (env as any).DB.prepare(`UPDATE social_links SET show_header = ? WHERE id = ?`)
      .bind(body.show_header ? 1 : 0, id)
      .run();
  }
  if ('show_footer' in body) {
    await (env as any).DB.prepare(`UPDATE social_links SET show_footer = ? WHERE id = ?`)
      .bind(body.show_footer ? 1 : 0, id)
      .run();
  }

  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const DELETE: APIRoute = async ({ request }) => {
  const user = await requireAuth(request);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  const { id } = await request.json();
  await (env as any).DB.prepare(`DELETE FROM social_links WHERE id = ?`).bind(String(id)).run();
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
