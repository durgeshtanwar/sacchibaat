import type { APIRoute } from 'astro';
import { recordPageView } from '../../lib/trafficAnalytics';

export const POST: APIRoute = async ({ request }) => {
  try {
    const raw = await request.text();
    let payload: { postId?: string; path?: string } = {};
    if (raw) {
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = {};
      }
    }

    const ip =
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      '0.0.0.0';
    const userAgent = request.headers.get('user-agent') || '';
    const path = String(payload.path || '/').slice(0, 300);
    const postId = payload.postId ? String(payload.postId).slice(0, 100) : undefined;

    const result = await recordPageView({ ip, userAgent, path, postId });
    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ ok: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
