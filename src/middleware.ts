import { defineMiddleware } from 'astro:middleware';
import { getBetterAuth } from './lib/betterAuth';

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, origin } = context.url;

  if (pathname === '/admin' || pathname === '/admin/') {
    return context.redirect('/newsroom', 302);
  }

  if (pathname === '/_emdash/api/auth/logout') {
    let signOutCookies: string[] = [];
    try {
      const auth = getBetterAuth(origin);
      const signOutRes = await auth.api.signOut({
        headers: context.request.headers,
        asResponse: true,
      });
      signOutCookies = signOutRes.headers.getSetCookie?.() ?? [];
    } catch {
      // ignore
    }
    const response = await next();
    if (signOutCookies.length > 0) {
      const headers = new Headers(response.headers);
      for (const cookie of signOutCookies) {
        headers.append('set-cookie', cookie);
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
    return response;
  }

  if (pathname.startsWith('/_emdash/admin') || pathname.startsWith('/newsroom')) {
    try {
      const auth = getBetterAuth(origin);
      const session = await auth.api.getSession({ headers: context.request.headers });
      if (!session?.user?.email) {
        const nextUrl = encodeURIComponent(pathname + context.url.search);
        return context.redirect(`/sign-in?next=${nextUrl}`);
      }
    } catch {
      return context.redirect(`/sign-in?next=${encodeURIComponent(pathname)}`);
    }
  }

  const response = await next();

  if (pathname.startsWith('/_emdash/admin') && response.status === 401) {
    return context.redirect(`/sign-in?next=${encodeURIComponent(pathname + context.url.search)}`);
  }

  return response;
});
