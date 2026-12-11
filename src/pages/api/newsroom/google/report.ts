import type { APIRoute } from 'astro';
import { requireNewsroomRole, jsonResponse } from '../../../../lib/newsroomAuth';
import { fetchGoogleKitReport } from '../../../../lib/googleKit';

export const GET: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  const url = new URL(request.url);
  const daysParam = url.searchParams.get('days');
  const days = daysParam === '7' ? 7 : 28;
  const refresh = url.searchParams.get('refresh') === '1';

  const report = await fetchGoogleKitReport(days, refresh);
  return jsonResponse(report, report.ok ? 200 : 400);
};
