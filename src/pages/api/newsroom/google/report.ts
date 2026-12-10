import type { APIRoute } from 'astro';
import { requireNewsroomAuth, jsonResponse } from '../../../../lib/newsroomAuth';
import { fetchGoogleKitReport } from '../../../../lib/googleKit';

export const GET: APIRoute = async ({ request }) => {
  const user = await requireNewsroomAuth(request);
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const url = new URL(request.url);
  const daysParam = url.searchParams.get('days');
  const days = daysParam === '7' ? 7 : 28;
  const refresh = url.searchParams.get('refresh') === '1';

  const report = await fetchGoogleKitReport(days, refresh);
  return jsonResponse(report, report.ok ? 200 : 400);
};
