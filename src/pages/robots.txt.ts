import type { APIRoute } from 'astro';
import { isModuleEnabled } from '../config/cms.config';

export const GET: APIRoute = async ({ url }) => {
  const origin = url.origin;
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /newsroom',
    'Disallow: /admin',
    'Disallow: /_emdash',
    'Disallow: /sign-in',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
  ];

  if (isModuleEnabled('news_sitemap' as any)) {
    lines.push(`Sitemap: ${origin}/news-sitemap.xml`);
  }

  lines.push('');

  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
