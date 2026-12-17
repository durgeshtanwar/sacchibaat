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
        return new Response(null, {
          status: 302,
          headers: {
            Location: `/sign-in?next=${nextUrl}`,
            'Cache-Control': 'no-store',
          },
        });
      }
    } catch {
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/sign-in?next=${encodeURIComponent(pathname)}`,
          'Cache-Control': 'no-store',
        },
      });
    }
  }

  if (isDashboardAlias) {
    const subPath = pathname.slice('/dashboard'.length);
    return context.rewrite(`/newsroom${subPath}${search}`);
  }

  const isPrivateRoute =
    pathname.startsWith('/newsroom') ||
    isDashboardAlias ||
    pathname.startsWith('/_emdash') ||
    pathname.startsWith('/api/') ||
    pathname === '/sign-in' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname.startsWith('/admin');

  const cookieHeader = context.request.headers.get('cookie') || '';
  const hasSession = cookieHeader.includes('better-auth');
  const isCacheablePublicGet = context.request.method === 'GET' && !isPrivateRoute && !hasSession;

  let edgeCache: Cache | null = null;
  let cacheKey: Request | null = null;
  if (isCacheablePublicGet) {
    try {
      const cacheStorage = (globalThis as any).caches;
      if (cacheStorage?.default) {
        edgeCache = cacheStorage.default as Cache;
        cacheKey = new Request(context.url.toString(), { method: 'GET' });
        const cached = await edgeCache.match(cacheKey);
        if (cached) {
          return cached;
        }
      }
    } catch {
      edgeCache = null;
    }
  }

  const response = await next();

  if (pathname.startsWith('/_emdash/admin') && response.status === 401) {
    return context.redirect(`/sign-in?next=${encodeURIComponent(pathname + context.url.search)}`);
  }

  if (isPrivateRoute || hasSession) {
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  if (isCacheablePublicGet && response.status === 200) {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
      const cachedResponse = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
      if (edgeCache && cacheKey) {
        try {
          const cfCtx = (context.locals as any)?.cfContext;
          const putPromise = edgeCache.put(cacheKey, cachedResponse.clone()).catch(() => {});
          if (typeof cfCtx?.waitUntil === 'function') {
            cfCtx.waitUntil(putPromise);
          }
        } catch {
          // ignore cache write failures
        }
      }
      return cachedResponse;
    }
  }

  return response;
});
