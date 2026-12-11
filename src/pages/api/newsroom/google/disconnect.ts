import type { APIRoute } from 'astro';
import { requireNewsroomRole, jsonResponse } from '../../../../lib/newsroomAuth';
import { disconnectGoogleOAuth } from '../../../../lib/googleKit';

export const POST: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  await disconnectGoogleOAuth();
  return jsonResponse({ ok: true });
};
