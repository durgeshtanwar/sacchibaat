import { env } from 'cloudflare:workers';
import { getNewsroomSettings, type NewsroomSettings } from './newsroomSettings';
import { getTrafficSummary } from './trafficAnalytics';

export interface AdPlacementInfo {
  key: string;
  name: string;
  size: string;
  desc: string;
}

export const AD_PLACEMENT_INFO: AdPlacementInfo[] = [
  { key: 'home_leaderboard', name: 'Homepage Leaderboard', size: '728×90 / Responsive', desc: 'सबसे ऊपर मुख्य समाचारों के साथ उच्च दृश्यता बैनर।' },
  { key: 'home_in_feed', name: 'Homepage In-Feed Banner', size: '728×90 / Native', desc: 'समाचार श्रेणियों के बीच पाठकों का ध्यान खींचने वाला स्थान।' },
  { key: 'sidebar_300x250', name: 'Sidebar Sponsor Box', size: '300×250', desc: 'हर पेज के दाएं कॉलम में लगातार दिखाई देने वाला बॉक्स।' },
  { key: 'article_after_headline', name: 'Article: After Headline', size: '728×90 / 336×280', desc: 'खबर के शीर्षक के ठीक नीचे, सर्वाधिक क्लिक वाला स्थान।' },
  { key: 'article_mid_body', name: 'Article: Mid-Body', size: 'Responsive / 336×280', desc: 'पढ़ते समय खबर के बीच दूसरे पैराग्राफ के बाद।' },
  { key: 'article_after_body', name: 'Article: End of Story', size: '728×90 / 336×280', desc: 'पूरी खबर पढ़ने के तुरंत बाद कॉल-टू-एक्शन के लिए उपयुक्त।' },
];

export interface AdvertisePageData {
  settings: NewsroomSettings;
  totalMonthlyViews: number;
  totalMonthlyReaders: number;
  meetsThreshold: boolean;
  placements: AdPlacementInfo[];
  activeSlotCounts: Record<string, number>;
  waNumber: string;
  bookHref: string;
}

export async function getAdvertisePageData(): Promise<AdvertisePageData> {
  const [settings, traffic] = await Promise.all([getNewsroomSettings(), getTrafficSummary()]);

  const totalMonthlyViews = traffic.views30d + settings.historical_views_offset;
  const totalMonthlyReaders = traffic.uniques30d + Math.round(settings.historical_views_offset * 0.45);
  const meetsThreshold = totalMonthlyViews >= settings.public_min_views_threshold;

  const activeSlotCounts: Record<string, number> = {};
  try {
    const e = env as any;
    const res = await e.DB.prepare(
      `SELECT placement, COUNT(*) AS cnt FROM ad_slots WHERE is_active = 1 GROUP BY placement`
    ).all();
    for (const row of res?.results || []) {
      activeSlotCounts[String(row.placement)] = Number(row.cnt || 0);
    }
  } catch {
    // ignore before DB init
  }

  const rawWa = (settings.ad_booking_whatsapp || settings.contact_phone || '').replace(/[^\d]/g, '');
  const waNumber = rawWa.length === 10 ? `91${rawWa}` : rawWa;
  const waMessage = encodeURIComponent(
    `नमस्ते ${settings.site_name} टीम, मुझे आपके न्यूज़ पोर्टल पर विज्ञापन (Ad Slot) बुक करने की जानकारी चाहिए।`
  );
  const bookHref = waNumber
    ? `https://wa.me/${waNumber}?text=${waMessage}`
    : settings.contact_email
    ? `mailto:${settings.contact_email}?subject=${encodeURIComponent(`Advertisement Inquiry - ${settings.site_name}`)}`
    : '/contact';

  return {
    settings,
    totalMonthlyViews,
    totalMonthlyReaders,
    meetsThreshold,
    placements: AD_PLACEMENT_INFO,
    activeSlotCounts,
    waNumber,
    bookHref,
  };
}
