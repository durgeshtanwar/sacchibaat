import type { APIRoute } from 'astro';
import { getPublicCorsHeaders } from '../../../../config/cms.config';
import { getCmsFormBySlug } from '../../../../lib/headlessCms';

export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: getPublicCorsHeaders(request.headers.get('origin')),
  });
};

export const GET: APIRoute = async ({ params, request }) => {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=60, s-maxage=300',
    ...getPublicCorsHeaders(request.headers.get('origin')),
  };

  const form = await getCmsFormBySlug(String(params.slug || ''), { includeWebhook: false });
  if (!form) {
    return new Response(JSON.stringify({ ok: false, error: 'Form not found' }), { status: 404, headers });
  }

  return new Response(JSON.stringify({ ok: true, form }), { status: 200, headers });
};
