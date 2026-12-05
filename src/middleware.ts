import { defineMiddleware } from 'astro:middleware';
import { getBetterAuth } from './lib/betterAuth';

const WP_ADMIN_SKIN_AND_MENU = `
<style id="tectrom-wp-admin-skin">
  body { background: #f0f0f1 !important; color: #1d2327 !important; }
  aside, [data-sidebar], nav[aria-label*="Admin" i], aside nav {
    background: #1d2327 !important;
    color: #f0f0f1 !important;
    border-right-color: #2c3338 !important;
  }
  aside li, aside a, aside a *, aside button, aside button *, nav[aria-label*="Admin" i] a, nav[aria-label*="Admin" i] a * {
    background-color: transparent !important;
    color: #f0f0f1 !important;
    border-radius: 2px !important;
  }
  aside a:hover, aside a:hover *, aside button:hover, aside button:hover *, aside [role="menuitem"]:hover, aside [role="menuitem"]:hover *, nav[aria-label*="Admin" i] a:hover, nav[aria-label*="Admin" i] a:hover * {
    background-color: #2c3338 !important;
    color: #72aee6 !important;
  }
  aside a[aria-current="page"], aside a[aria-current="page"] *, aside a[data-active="true"], aside a[data-active="true"] *, aside a[data-wp-active="true"], aside a[data-wp-active="true"] * {
    background-color: #2271b1 !important;
    color: #ffffff !important;
    font-weight: 600 !important;
  }
  main { background: #f0f0f1 !important; }
  button[type="submit"], [data-variant="primary"] {
    background-color: #2271b1 !important;
    border-color: #2271b1 !important;
    color: #ffffff !important;
    border-radius: 3px !important;
  }
  button[type="submit"]:hover, [data-variant="primary"]:hover {
    background-color: #135e96 !important;
    border-color: #135e96 !important;
  }
</style>
<script>
(function () {
  function syncSidebar() {
    var nav = document.querySelector('aside nav, nav[aria-label], aside ul');
    if (!nav) return;
    var items = [
      { id: 'sb-newsroom-hub-link', href: '/newsroom', text: 'Newsroom Hub' },
      { id: 'sb-ad-inserter-link', href: '/newsroom/ads', text: 'Ad Inserter (Ads)' },
      { id: 'sb-social-links-link', href: '/newsroom/social', text: 'Social Links' }
    ];
    var sample = nav.querySelector('a[href*="/_emdash/admin/"]');
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (document.getElementById(item.id)) continue;
      var link = document.createElement('a');
      link.id = item.id;
      link.href = item.href;
      link.textContent = item.text;
      if (sample && sample.className) {
        link.className = sample.className;
      } else {
        link.style.cssText = 'display:block;padding:8px 12px;font-weight:600;color:#72aee6;';
      }
      var container = sample && sample.parentElement && sample.parentElement.tagName === 'LI' ? document.createElement('li') : null;
      if (container) {
        container.appendChild(link);
        sample.parentElement.parentElement.appendChild(container);
      } else {
        nav.appendChild(link);
      }
    }
    var cur = location.pathname.replace(/\\/$/, '');
    nav.querySelectorAll('a[href]').forEach(function (a) {
      try {
        var p = new URL(a.href, location.origin).pathname.replace(/\\/$/, '');
        if (p === cur) a.setAttribute('data-wp-active', 'true');
        else a.removeAttribute('data-wp-active');
      } catch (e) {}
    });
  }
  syncSidebar();
  new MutationObserver(syncSidebar).observe(document.documentElement, { childList: true, subtree: true });
})();
</script>
</body>`;

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, origin } = context.url;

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

  if (
    pathname.startsWith('/_emdash/admin') &&
    response.headers.get('content-type')?.includes('text/html')
  ) {
    const html = await response.text();
    if (html.includes('</body>')) {
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      return new Response(html.replace('</body>', WP_ADMIN_SKIN_AND_MENU), {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
    return new Response(html, response);
  }

  return response;
});
