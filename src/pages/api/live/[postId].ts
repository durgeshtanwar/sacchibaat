import type { APIRoute } from 'astro';
import { getLiveUpdates, isPostLive } from '../../../lib/liveUpdates';

export const GET: APIRoute = async ({ params }) => {
  const postId = String(params.postId || '').trim();
  if (!postId) {
    return new Response(JSON.stringify({ ok: false, updates: [] }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const [isLive, updates] = await Promise.all([isPostLive(postId), getLiveUpdates(postId, 100)]);

  return new Response(JSON.stringify({ ok: true, isLive, updates }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
};
