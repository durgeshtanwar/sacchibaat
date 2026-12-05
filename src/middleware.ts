import { defineMiddleware } from 'astro:middleware';
import { getBetterAuth } from './lib/betterAuth';

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, origin } = context.url;

  if (pathname === '/admin' || pathname === '/admin/') {
    return context.redirect('/_emdash/admin', 302);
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

  if (
    pathname.startsWith('/_emdash/admin') &&
    response.headers.get('content-type')?.includes('text/html')
  ) {
    let html = await response.text();
    let modified = false;

    if (/<title>[\s\S]*?<\/title>/i.test(html)) {
      html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>Tectrom CMS</title>');
      modified = true;
    }

    if (html.includes('</head>')) {
      html = html.replace(
        '</head>',
        [
          '<link rel="manifest" href="/admin/manifest.webmanifest" />',
          '<meta name="apple-mobile-web-app-capable" content="yes" />',
          '<meta name="theme-color" content="#B91C1C" />',
          '<link rel="apple-touch-icon" href="/icons/admin-192.png" />',
          '<link rel="stylesheet" href="/tectrom-admin.css" />',
          '</head>',
        ].join('\n')
      );
      modified = true;
    }

    if (html.includes('</body>')) {
      html = html.replace('</body>', '<script src="/tectrom-admin.js" defer></script>\n</body>');
      modified = true;
    }

    if (modified) {
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      return new Response(html, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    return new Response(html, response);
  }

  return response;
});
