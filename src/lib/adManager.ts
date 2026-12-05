import { env } from 'cloudflare:workers';

export type AdPlacement =
  | 'article_after_headline'
  | 'article_mid_body'
  | 'article_after_body'
  | 'sidebar_300x250'
  | 'home_leaderboard'
  | 'home_in_feed';

export interface AdSlotItem {
  id: string;
  title: string;
  placement: AdPlacement;
  image_url: string;
  target_url: string;
  html_snippet: string;
  desk_slug: string;
  sort_order: number;
}

function getD1(): any {
  try {
    return (env as any)?.DB ?? null;
  } catch {
    return null;
  }
}

export async function getAdsByPlacement(
  placement: AdPlacement,
  deskSlug = 'all'
): Promise<AdSlotItem[]> {
  const db = getD1();
  if (!db) return [];

  try {
    const nowIso = new Date().toISOString();
    const { results } = await db
      .prepare(
        `SELECT id, title, placement, image_url, target_url, html_snippet, desk_slug, sort_order
         FROM ad_slots
         WHERE is_active = 1
           AND placement = ?
           AND (desk_slug = 'all' OR desk_slug = ?)
           AND (starts_at IS NULL OR starts_at <= ?)
           AND (ends_at IS NULL OR ends_at >= ?)
         ORDER BY sort_order ASC`
      )
      .bind(placement, deskSlug, nowIso, nowIso)
      .all();

    return (results ?? []).map((r: any) => ({
      id: String(r.id),
      title: String(r.title ?? 'विज्ञापन'),
      placement: String(r.placement) as AdPlacement,
      image_url: String(r.image_url ?? ''),
      target_url: String(r.target_url ?? ''),
      html_snippet: String(r.html_snippet ?? ''),
      desk_slug: String(r.desk_slug ?? 'all'),
      sort_order: Number(r.sort_order ?? 0),
    }));
  } catch {
    return [];
  }
}

export function renderAdHtml(ads: AdSlotItem[]): string {
  if (!ads || ads.length === 0) return '';
  const items = ads
    .map((ad) => {
      if (ad.html_snippet) {
        return `<div class="ad-unit">${ad.html_snippet}</div>`;
      }
      if (!ad.image_url) return '';
      const img = `<img src="${ad.image_url}" alt="${ad.title.replace(/"/g, '&quot;')}" loading="lazy" />`;
      return ad.target_url
        ? `<a href="${ad.target_url}" target="_blank" rel="noopener noreferrer sponsored" class="ad-unit">${img}</a>`
        : `<div class="ad-unit">${img}</div>`;
    })
    .filter(Boolean)
    .join('');

  if (!items) return '';
  return `<aside class="ad-inserter-block" aria-label="विज्ञापन"><span class="ad-inserter-label">विज्ञापन</span><div class="ad-inserter-stack">${items}</div></aside>`;
}

/**
 * Splits article HTML after the Nth closing </p> tag and injects mid-article ads
 * (matching WordPress Ad Inserter "After paragraph N" behavior).
 */
export function injectMidArticleAds(
  bodyHtml: string,
  ads: AdSlotItem[],
  afterParagraph = 2
): string {
  const block = renderAdHtml(ads);
  if (!block || !bodyHtml) return bodyHtml;

  let count = 0;
  let inserted = false;
  const result = bodyHtml.replace(/<\/p>/gi, (match) => {
    count++;
    if (!inserted && count === afterParagraph) {
      inserted = true;
      return `${match}\n${block}`;
    }
    return match;
  });

  return inserted ? result : `${bodyHtml}\n${block}`;
}
