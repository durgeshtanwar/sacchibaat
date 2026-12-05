import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const origin = new URL(request.url).origin;
  let siteName = 'सच्ची बात';
  let shortName = 'सच्ची बात';
  const brandColor = '#B91C1C';

  try {
    const db = (env as any)?.DB;
    if (db) {
      const row = await db
        .prepare("SELECT value FROM options WHERE name = 'site:info' LIMIT 1")
        .first();
      if (row?.value) {
        const parsed = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
        if (parsed?.title) {
          siteName = String(parsed.title);
          shortName = String(parsed.title);
        }
      }
    }
  } catch {
    // Use default siteName
  }

  const manifest = {
    id: `${origin}/admin`,
    name: `${siteName} — Tectrom CMS`,
    short_name: `${shortName} CMS`,
    start_url: '/admin',
    scope: '/admin',
    display: 'standalone',
    theme_color: brandColor,
    background_color: '#141413',
    icons: [
      {
        src: '/icons/admin-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: '/icons/admin-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: '/icons/admin-icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };

  return new Response(JSON.stringify(manifest, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'no-cache',
    },
  });
};
