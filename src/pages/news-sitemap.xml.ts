import type { APIRoute } from 'astro';
import { isModuleEnabled } from '../config/cms.config';
import { NEWSROOM_CONFIG } from '../../newsroom.config';
import { getAllArticles, articleUrl } from '../lib/newsData';
import { getNewsroomSettings } from '../lib/newsroomSettings';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async ({ url }) => {
  if (!isModuleEnabled('articles')) {
    return new Response('Not Found', { status: 404 });
  }
  const origin = url.origin;
  const [articles, settings] = await Promise.all([getAllArticles(100), getNewsroomSettings()]);
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  const recent = articles.filter((a) => {
    const ts = Date.parse(a.published_at || '');
    return Number.isFinite(ts) && ts >= cutoff;
  });

  const pubName = settings.site_name || NEWSROOM_CONFIG.siteName;
  const lang = NEWSROOM_CONFIG.lang || 'hi';

  const itemsXml = recent
    .map((a) => {
      const loc = `${origin}${articleUrl(a)}`;
      const pubDate = new Date(a.published_at).toISOString();
      return `  <url>
    <loc>${escapeXml(loc)}</loc>
    <news:news>
      <news:publication>
        <news:name>${escapeXml(pubName)}</news:name>
        <news:language>${escapeXml(lang)}</news:language>
      </news:publication>
      <news:publication_date>${pubDate}</news:publication_date>
      <news:title>${escapeXml(a.title)}</news:title>
    </news:news>
  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${itemsXml}
</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
