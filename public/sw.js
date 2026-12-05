const CACHE_NAME = 'tectrom-cms-v1-' + self.location.host;
const STATIC_ASSETS = [
  '/tectrom-admin.css',
  '/tectrom-admin.js',
  '/icons/admin-192.png',
  '/icons/admin-512.png',
  '/icons/admin-icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('tectrom-cms-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Keep all CMS HTML, auth, and API requests strictly network-only
  if (
    url.pathname.startsWith('/_emdash/') ||
    url.pathname.startsWith('/admin') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/newsroom')
  ) {
    return;
  }

  const isStaticOverlayAsset =
    url.pathname === '/tectrom-admin.css' ||
    url.pathname === '/tectrom-admin.js' ||
    url.pathname.startsWith('/icons/');

  if (!isStaticOverlayAsset) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
