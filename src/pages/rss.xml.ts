import type { APIRoute } from 'astro';
import { getAllArticles, articleUrl } from '../lib/newsData';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async () => {
  const articles = (await getAllArticles()).slice(0, 20);
  const itemsXml = articles
    .map((a) => {
      const link = `https://sacchibaat.in${articleUrl(a)}`;
      return `
    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${new Date(a.published_at).toUTCString()}</pubDate>
      <description>${escapeXml(a.dek || a.title)}</description>
      <category>${escapeXml(a.desk_name_hi)}</category>
    </item>`;
    })
    .join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>सच्ची बात (Sacchi Baat)</title>
    <link>https://sacchibaat.in/</link>
    <description>सदा रहे सच के साथ — बीकानेर और राजस्थान समाचार</description>
    <language>hi</language>${itemsXml}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
