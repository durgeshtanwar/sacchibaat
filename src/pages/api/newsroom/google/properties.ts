import type { APIRoute } from 'astro';
import { requireNewsroomRole, jsonResponse } from '../../../../lib/newsroomAuth';
import { getValidAccessToken, listGoogleProperties } from '../../../../lib/googleKit';

export const GET: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  const { token, error } = await getValidAccessToken();
  if (!token) {
    return jsonResponse(
      { ok: false, error: error || 'Not connected', needsReconnect: error === 'invalid_grant' },
      400
    );
  }

  const properties = await listGoogleProperties(token);
  return jsonResponse({ ok: true, ...properties });
};
