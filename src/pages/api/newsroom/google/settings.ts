import type { APIRoute } from 'astro';
import { requireNewsroomRole, jsonResponse } from '../../../../lib/newsroomAuth';
import { getSafeGoogleKitConfig, saveGoogleKitSettings } from '../../../../lib/googleKit';

export const GET: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  const config = await getSafeGoogleKitConfig();
  return jsonResponse({ ok: true, config });
};

export const POST: APIRoute = async ({ request }) => {
  const { errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    await saveGoogleKitSettings({
      gsc_verification_code: body.gsc_verification_code,
      gsc_site_url: body.gsc_site_url,
      ga4_measurement_id: body.ga4_measurement_id,
      ga4_property_id: body.ga4_property_id,
      adsense_publisher_id: body.adsense_publisher_id,
      adsense_auto_ads: body.adsense_auto_ads,
      ads_txt_content: body.ads_txt_content,
    });
    const config = await getSafeGoogleKitConfig();
    return jsonResponse({ ok: true, config });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Failed to save Google Kit settings' }, 500);
  }
};
