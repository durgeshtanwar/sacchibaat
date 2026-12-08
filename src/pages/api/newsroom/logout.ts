import type { APIRoute } from 'astro';
import { getBetterAuth } from '../../../lib/betterAuth';

export const POST: APIRoute = async ({ request }) => {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  try {
    const auth = getBetterAuth(new URL(request.url).origin);
    const signOutRes = await auth.api.signOut({
      headers: request.headers,
      asResponse: true,
    });
    const cookies = signOutRes.headers.getSetCookie?.() ?? [];
    for (const cookie of cookies) {
      headers.append('set-cookie', cookie);
    }
  } catch {
    // ignore signOut errors and still clear client session state
  }
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
};
