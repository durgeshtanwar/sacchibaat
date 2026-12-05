import { env } from 'cloudflare:workers';

export type SocialPlatform =
  | 'youtube'
  | 'facebook'
  | 'instagram'
  | 'x'
  | 'whatsapp'
  | 'telegram'
  | 'linkedin';

export interface SocialLinkItem {
  id: string;
  platform: SocialPlatform;
  label: string;
  url: string;
  show_header: boolean;
  show_footer: boolean;
  sort_order: number;
}

export async function getSocialLinks(location?: 'header' | 'footer'): Promise<SocialLinkItem[]> {
  try {
    const db = (env as any)?.DB;
    if (!db) return [];
    const whereExtra =
      location === 'header'
        ? 'AND show_header = 1'
        : location === 'footer'
          ? 'AND show_footer = 1'
          : '';
    const { results } = await db
      .prepare(
        `SELECT id, platform, label, url, show_header, show_footer, sort_order
         FROM social_links
         WHERE is_active = 1 ${whereExtra}
         ORDER BY sort_order ASC, created_at ASC`
      )
      .all();

    return (results ?? []).map((r: any) => ({
      id: String(r.id),
      platform: String(r.platform) as SocialPlatform,
      label: String(r.label ?? r.platform),
      url: String(r.url ?? ''),
      show_header: Boolean(r.show_header),
      show_footer: Boolean(r.show_footer),
      sort_order: Number(r.sort_order ?? 0),
    }));
  } catch {
    return [];
  }
}
