import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { CMS_CONFIG, isModuleEnabled } from '../config/cms.config';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async ({ url }) => {
  const origin = url.origin;
  const db = (env as any)?.DB;
  const isNewsroom = CMS_CONFIG.vertical === 'newsroom';

  const staticPaths = isNewsroom
    ? ['/', '/about', '/contact', '/advertise', '/web-stories']
    : ['/', '/about', '/contact'];

  const urlEntries: string[] = staticPaths.map(
    (p) => `  <url><loc>${escapeXml(`${origin}${p}`)}</loc><changefreq>daily</changefreq></url>`
  );

  if (db) {
    if (isNewsroom && isModuleEnabled('desks')) {
      try {
        const res = await db.prepare(`SELECT slug FROM taxonomies WHERE name = 'category' ORDER BY sort_order ASC`).all();
        for (const d of res?.results || []) {
          if (d?.slug) {
            urlEntries.push(`  <url><loc>${escapeXml(`${origin}/category/${d.slug}`)}</loc><changefreq>daily</changefreq></url>`);
          }
        }
      } catch {}
    }

    if (isModuleEnabled('pages')) {
      try {
        const res = await db.prepare(`SELECT slug, updated_at FROM cms_pages WHERE status = 'published'`).all();
        for (const p of res?.results || []) {
          if (!p?.slug || ['about', 'contact'].includes(String(p.slug))) continue;
          const lastmod = p.updated_at ? String(p.updated_at).slice(0, 10) : '';
          urlEntries.push(
            `  <url><loc>${escapeXml(`${origin}/${p.slug}`)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`
          );
        }
      } catch {}
    }

    if (isModuleEnabled('articles')) {
      try {
        const res = await db
          .prepare(
            `SELECT slug, published_at, updated_at FROM ec_posts
             WHERE status = 'published' AND deleted_at IS NULL
             ORDER BY COALESCE(published_at, updated_at, created_at) DESC LIMIT 500`
          )
          .all();
        for (const a of res?.results || []) {
          if (!a?.slug) continue;
          let postPath = `/posts/${a.slug}`;
          if (isNewsroom && a.published_at) {
            const [y = '2026', m = '01', d = '01'] = String(a.published_at).split('T')[0].split('-');
            postPath = `/${y}/${m}/${d}/${a.slug}/`;
          }
          const lastmod = a.published_at ? String(a.published_at).slice(0, 10) : '';
          urlEntries.push(
            `  <url><loc>${escapeXml(`${origin}${postPath}`)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`
          );
        }
      } catch {}
    }

    if (isNewsroom && isModuleEnabled('stories')) {
      try {
        const res = await db
          .prepare(`SELECT slug, updated_at FROM web_stories WHERE status = 'published' ORDER BY published_at DESC LIMIT 100`)
          .all();
        for (const s of res?.results || []) {
          if (!s?.slug) continue;
          const lastmod = s.updated_at ? String(s.updated_at).slice(0, 10) : '';
          urlEntries.push(
            `  <url><loc>${escapeXml(`${origin}/web-stories/${s.slug}`)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`
          );
        }
      } catch {}
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlEntries.join('\n')}
</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
