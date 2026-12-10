import type { APIRoute } from 'astro';
import { getAllDesks, getAllArticles, articleUrl } from '../lib/newsData';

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
  const [desks, articles] = await Promise.all([getAllDesks(), getAllArticles(500)]);

  const staticPaths = ['/', '/about', '/contact'];
  const deskPaths = desks.map((d) => `/category/${d.slug}`);

  const urlEntries: string[] = [];
  for (const p of [...staticPaths, ...deskPaths]) {
    urlEntries.push(`  <url><loc>${escapeXml(`${origin}${p}`)}</loc><changefreq>daily</changefreq></url>`);
  }

  for (const a of articles) {
    const loc = `${origin}${articleUrl(a)}`;
    const lastmod = a.published_at ? new Date(a.published_at).toISOString().slice(0, 10) : '';
    urlEntries.push(
      `  <url><loc>${escapeXml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`
    );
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
