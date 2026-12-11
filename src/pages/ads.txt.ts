import type { APIRoute } from 'astro';
import { isModuleEnabled } from '../config/cms.config';
import { getPublicGoogleKitConfig, resolveAdsTxtContent } from '../lib/googleKit';

export const GET: APIRoute = async () => {
  if (!isModuleEnabled('ads')) {
    return new Response('Not Found', { status: 404 });
  }
  const config = await getPublicGoogleKitConfig();
  const body = resolveAdsTxtContent(config);

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
