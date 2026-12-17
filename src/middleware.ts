import { defineMiddleware } from 'astro:middleware';
import { getBetterAuth } from './lib/betterAuth';
import { requireNewsroomAuth } from './lib/newsroomAuth';
import { ADMIN_BASE_PATH } from './lib/adminBase';

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, origin, search } = context.url;

  if (pathname === '/admin' || pathname === '/admin/') {
    return context.redirect(ADMIN_BASE_PATH, 302);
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

  const isDashboardAlias = pathname === '/dashboard' || pathname.startsWith('/dashboard/');

  if (pathname.startsWith('/_emdash/admin') || pathname.startsWith('/newsroom') || isDashboardAlias) {
    try {
      const auth = await requireNewsroomAuth(context.request);
      if (!auth?.email) {
        const nextUrl = encodeURIComponent(pathname + search);
        return context.redirect(`/sign-in?next=${nextUrl}`);
      }
    } catch {
      return context.redirect(`/sign-in?next=${encodeURIComponent(pathname)}`);
    }
  }

  if (isDashboardAlias) {
    const subPath = pathname.slice('/dashboard'.length);
    return context.rewrite(`/newsroom${subPath}${search}`);
  }

  const response = await next();

  if (pathname.startsWith('/_emdash/admin') && response.status === 401) {
    return context.redirect(`/sign-in?next=${encodeURIComponent(pathname + context.url.search)}`);
  }

  return response;
});
