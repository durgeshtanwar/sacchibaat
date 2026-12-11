import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomAuth } from '../../../../lib/newsroomAuth';
import { autoConfigureGoogleKitFromOAuth, saveGoogleOAuthTokens } from '../../../../lib/googleKit';

function getCookie(header: string | null, name: string): string {
  if (!header) return '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

export const GET: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request, ['admin']);
  const url = new URL(request.url);
  if (!user) {
    return Response.redirect(`${url.origin}/sign-in?next=${encodeURIComponent('/newsroom/google')}`, 302);
  }
  if (user.forbidden) {
    return Response.redirect(`${url.origin}/newsroom`, 302);
  }

  const clearCookie = 'gkit_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
  const redirectWithError = (code: string) =>
    new Response(null, {
      status: 302,
      headers: {
        Location: `${url.origin}/newsroom/google?oauth_error=${encodeURIComponent(code)}`,
        'Set-Cookie': clearCookie,
      },
    });

  const oauthError = url.searchParams.get('error');
  if (oauthError) return redirectWithError(oauthError);

  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const expectedState = getCookie(request.headers.get('cookie'), 'gkit_oauth_state');

  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectWithError('invalid_state');
  }

  const e = env as any;
  if (!e?.GOOGLE_CLIENT_ID || !e?.GOOGLE_CLIENT_SECRET) {
    return redirectWithError('not_configured');
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: String(e.GOOGLE_CLIENT_ID),
        client_secret: String(e.GOOGLE_CLIENT_SECRET),
        redirect_uri: `${url.origin}/api/newsroom/google/callback`,
        grant_type: 'authorization_code',
      }),
    });
    const tokenJson = (await tokenRes.json()) as any;
    if (!tokenRes.ok || !tokenJson?.access_token) {
      return redirectWithError(String(tokenJson?.error || 'token_exchange_failed'));
    }

    let email = String(user.email || '');
    try {
      const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (userRes.ok) {
        const userInfo = (await userRes.json()) as any;
        if (userInfo?.email) email = String(userInfo.email);
      }
    } catch {
      // fallback to Better Auth user email
    }

    await saveGoogleOAuthTokens({
      connected_email: email,
      access_token: String(tokenJson.access_token),
      refresh_token: tokenJson.refresh_token ? String(tokenJson.refresh_token) : undefined,
      expires_in: Number(tokenJson.expires_in || 3600),
    });

    try {
      await autoConfigureGoogleKitFromOAuth(String(tokenJson.access_token), url.origin);
    } catch {
      // Auto-fill is best-effort; tokens are already saved
    }

    return new Response(null, {
      status: 302,
      headers: {
        Location: `${url.origin}/newsroom/google?connected=1`,
        'Set-Cookie': clearCookie,
      },
    });
  } catch {
    return redirectWithError('callback_failed');
  }
};
