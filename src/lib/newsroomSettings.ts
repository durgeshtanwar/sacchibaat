import { env } from 'cloudflare:workers';
import { NEWSROOM_CONFIG } from '../../newsroom.config';
import { CMS_CONFIG } from '../config/cms.config';

export interface NewsroomSettings {
  site_name: string;
  tagline: string;
  edition_label: string;
  location_label: string;
  breaking_enabled: number;
  breaking_label: string;
  contact_email: string;
  contact_phone: string;
  office_address: string;
  footer_about: string;
  copyright_text: string;
  show_public_visitor_counter: number;
  show_article_view_counts: number;
  public_min_views_threshold: number;
  historical_views_offset: number;
  ad_booking_whatsapp: string;
  whatsapp_button_url: string;
  article_template: 'classic-right' | 'left-sidebar' | 'hero-top-right';
}

export interface NewsroomPage {
  slug: string;
  title: string;
  body: string;
  updated_at: string;
}

const DEFAULT_SETTINGS: NewsroomSettings = {
  site_name: CMS_CONFIG.siteName || NEWSROOM_CONFIG.siteName,
  tagline: NEWSROOM_CONFIG.tagline,
  edition_label: NEWSROOM_CONFIG.editionLabel,
  location_label: NEWSROOM_CONFIG.locationLabel,
  breaking_enabled: CMS_CONFIG.vertical === 'newsroom' ? 1 : 0,
  breaking_label: CMS_CONFIG.vertical === 'newsroom' ? 'ब्रेकिंग न्यूज़' : '',
  contact_email: '',
  contact_phone: '',
  office_address: '',
  footer_about: '',
  copyright_text: `© ${new Date().getFullYear()} ${CMS_CONFIG.siteName || NEWSROOM_CONFIG.siteName}`,
  show_public_visitor_counter: 0,
  show_article_view_counts: 0,
  public_min_views_threshold: 10000,
  historical_views_offset: 0,
  ad_booking_whatsapp: '',
  whatsapp_button_url: '',
  article_template: 'classic-right',
};

const SETTINGS_CACHE_TTL_MS = 60_000;
let cachedSettings: { value: NewsroomSettings; expiresAt: number } | null = null;

export function invalidateNewsroomSettingsCache() {
  cachedSettings = null;
}

export async function getNewsroomSettings(): Promise<NewsroomSettings> {
  if (cachedSettings && Date.now() < cachedSettings.expiresAt) {
    return cachedSettings.value;
  }
  const e = env as any;
  if (!e?.DB) return DEFAULT_SETTINGS;
  try {
    let row: any = null;
    try {
      row = await e.DB.prepare(
        `SELECT site_name, tagline, edition_label, location_label, breaking_enabled, breaking_label,
                contact_email, contact_phone, office_address, footer_about, copyright_text,
                show_public_visitor_counter, show_article_view_counts, public_min_views_threshold,
                historical_views_offset, ad_booking_whatsapp, whatsapp_button_url, article_template
         FROM newsroom_settings WHERE id = 'default' LIMIT 1`
      ).first();
    } catch {
      try {
        row = await e.DB.prepare(
          `SELECT site_name, tagline, edition_label, location_label, breaking_enabled, breaking_label,
                  contact_email, contact_phone, office_address, footer_about, copyright_text,
                  show_public_visitor_counter, show_article_view_counts, public_min_views_threshold,
                  historical_views_offset, ad_booking_whatsapp, article_template
           FROM newsroom_settings WHERE id = 'default' LIMIT 1`
        ).first();
      } catch {
        row = await e.DB.prepare(
          `SELECT site_name, tagline, edition_label, location_label, breaking_enabled, breaking_label,
                  contact_email, contact_phone, office_address, footer_about, copyright_text
           FROM newsroom_settings WHERE id = 'default' LIMIT 1`
        ).first();
      }
    }
    if (!row) return DEFAULT_SETTINGS;
    const result: NewsroomSettings = {
      site_name: String(row.site_name || DEFAULT_SETTINGS.site_name),
      tagline: String(row.tagline || DEFAULT_SETTINGS.tagline),
      edition_label: String(row.edition_label || DEFAULT_SETTINGS.edition_label),
      location_label: String(row.location_label || DEFAULT_SETTINGS.location_label),
      breaking_enabled: Number(row.breaking_enabled ?? 1),
      breaking_label: String(row.breaking_label || DEFAULT_SETTINGS.breaking_label),
      contact_email: String(row.contact_email || ''),
      contact_phone: String(row.contact_phone || ''),
      office_address: String(row.office_address || ''),
      footer_about: String(row.footer_about || DEFAULT_SETTINGS.footer_about),
      copyright_text: String(row.copyright_text || DEFAULT_SETTINGS.copyright_text),
      show_public_visitor_counter: Number(row.show_public_visitor_counter ?? 0),
      show_article_view_counts: Number(row.show_article_view_counts ?? 0),
      public_min_views_threshold: Number(row.public_min_views_threshold ?? 10000),
      historical_views_offset: Number(row.historical_views_offset ?? 0),
      ad_booking_whatsapp: String(row.ad_booking_whatsapp || ''),
      whatsapp_button_url: String(row.whatsapp_button_url || ''),
      article_template: (['classic-right', 'left-sidebar', 'hero-top-right'].includes(String(row.article_template || ''))
        ? String(row.article_template)
        : 'classic-right') as 'classic-right' | 'left-sidebar' | 'hero-top-right',
    };
    cachedSettings = { value: result, expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS };
    return result;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function getNewsroomPage(slug: string): Promise<NewsroomPage | null> {
  const e = env as any;
  if (!e?.DB) return null;
  try {
    const row = await e.DB.prepare(
      `SELECT slug, title, body, updated_at FROM newsroom_pages WHERE slug = ? LIMIT 1`
    ).bind(slug).first();
    if (!row) return null;
    return {
      slug: String(row.slug),
      title: String(row.title),
      body: String(row.body),
      updated_at: String(row.updated_at || ''),
    };
  } catch {
    return null;
  }
}
