import type { APIRoute } from 'astro';
import { requireNewsroomAuth, jsonResponse } from '../../../../lib/newsroomAuth';
import { disconnectGoogleOAuth } from '../../../../lib/googleKit';

export const POST: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  await disconnectGoogleOAuth();
  return jsonResponse({ ok: true });
};
