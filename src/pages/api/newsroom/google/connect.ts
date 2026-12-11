import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomAuth } from '../../../../lib/newsroomAuth';
import { GOOGLE_KIT_SCOPES } from '../../../../lib/googleKit';

export const GET: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request, ['admin']);
  const url = new URL(request.url);
  if (!user) {
    return Response.redirect(`${url.origin}/sign-in?next=${encodeURIComponent('/newsroom/google')}`, 302);
  }
  if (user.forbidden) {
    return Response.redirect(`${url.origin}/newsroom`, 302);
  }

  const e = env as any;
  if (!e?.GOOGLE_CLIENT_ID || !e?.GOOGLE_CLIENT_SECRET) {
    return Response.redirect(`${url.origin}/newsroom/google?oauth_error=not_configured`, 302);
  }

  const state = crypto.randomUUID();
  const redirectUri = `${url.origin}/api/newsroom/google/callback`;
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', String(e.GOOGLE_CLIENT_ID));
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', GOOGLE_KIT_SCOPES.join(' '));
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', state);

  const isHttps = url.protocol === 'https:';
  const cookie = [
    `gkit_oauth_state=${encodeURIComponent(state)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=600',
    ...(isHttps ? ['Secure'] : []),
  ].join('; ');

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl.toString(),
      'Set-Cookie': cookie,
    },
  });
};
