import type { APIRoute } from 'astro';
import { requireNewsroomAuth, jsonResponse } from '../../../../lib/newsroomAuth';
import { getValidAccessToken, listGoogleProperties } from '../../../../lib/googleKit';

export const GET: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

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
