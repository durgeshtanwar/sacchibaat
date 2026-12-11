import { env } from 'cloudflare:workers';

export type CmsBlockType = 'slider' | 'testimonials' | 'faq' | 'grid';
export type CmsFieldType = 'text' | 'email' | 'tel' | 'select' | 'textarea' | 'date';

export interface CmsPageSectionRef {
  kind: 'block' | 'form';
  slug: string;
}

export interface CmsPageRecord {
  id: string;
  slug: string;
  title: string;
  seo_title: string;
  seo_description: string;
  body_html: string;
  sections: CmsPageSectionRef[];
  status: 'published' | 'draft';
  updated_at: string;
}

export interface CmsBlockItemRecord {
  id: string;
  block_id: string;
  sort_order: number;
  title: string;
  subtitle: string;
  body: string;
  media_url: string;
  cta_label: string;
  cta_url: string;
  meta: Record<string, any>;
  is_active: number;
  updated_at: string;
}

export interface CmsBlockRecord {
  id: string;
  slug: string;
  title: string;
  block_type: CmsBlockType;
  config: Record<string, any>;
  is_active: number;
  updated_at: string;
  items: CmsBlockItemRecord[];
}

export interface CmsFormField {
  name: string;
  label: string;
  type: CmsFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

export interface CmsFormRecord {
  id: string;
  slug: string;
  title: string;
  fields: CmsFormField[];
  honeypot_enabled: boolean;
  submit_label: string;
  success_message: string;
  webhook_url?: string;
  is_active: number;
  updated_at: string;
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export async function getCmsPageBySlug(slug: string, includeDrafts = false): Promise<CmsPageRecord | null> {
  try {
    const db = (env as any)?.DB;
    if (!db) return null;
    const clean = normalizeSlug(slug);
    if (!clean) return null;

    const sql = includeDrafts
      ? `SELECT id, slug, title, seo_title, seo_description, body_html, sections_json, status, updated_at FROM cms_pages WHERE slug = ? LIMIT 1`
      : `SELECT id, slug, title, seo_title, seo_description, body_html, sections_json, status, updated_at FROM cms_pages WHERE slug = ? AND status = 'published' LIMIT 1`;

    const row = await db.prepare(sql).bind(clean).first();
    if (!row) return null;

    const rawSections = safeJsonParse<any[]>(row.sections_json, []);
    const sections: CmsPageSectionRef[] = Array.isArray(rawSections)
      ? rawSections
          .filter((s) => s && (s.kind === 'block' || s.kind === 'form') && s.slug)
          .map((s) => ({ kind: s.kind, slug: String(s.slug) }))
      : [];

    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title || ''),
      seo_title: String(row.seo_title || ''),
      seo_description: String(row.seo_description || ''),
      body_html: String(row.body_html || ''),
      sections,
      status: row.status === 'draft' ? 'draft' : 'published',
      updated_at: String(row.updated_at || ''),
    };
  } catch {
    return null;
  }
}

export async function getCmsBlockBySlug(slug: string, includeInactive = false): Promise<CmsBlockRecord | null> {
  try {
    const db = (env as any)?.DB;
    if (!db) return null;
    const clean = normalizeSlug(slug);
    if (!clean) return null;

    const blockSql = includeInactive
      ? `SELECT id, slug, title, block_type, config_json, is_active, updated_at FROM cms_blocks WHERE slug = ? LIMIT 1`
      : `SELECT id, slug, title, block_type, config_json, is_active, updated_at FROM cms_blocks WHERE slug = ? AND is_active = 1 LIMIT 1`;

    const row = await db.prepare(blockSql).bind(clean).first();
    if (!row) return null;

    const itemsSql = includeInactive
      ? `SELECT id, block_id, sort_order, title, subtitle, body, media_url, cta_label, cta_url, meta_json, is_active, updated_at
         FROM cms_block_items WHERE block_id = ? ORDER BY sort_order ASC, updated_at ASC`
      : `SELECT id, block_id, sort_order, title, subtitle, body, media_url, cta_label, cta_url, meta_json, is_active, updated_at
         FROM cms_block_items WHERE block_id = ? AND is_active = 1 ORDER BY sort_order ASC, updated_at ASC`;

    const itemsRes = await db.prepare(itemsSql).bind(String(row.id)).all();
    const items: CmsBlockItemRecord[] = (itemsRes?.results || []).map((it: any) => ({
      id: String(it.id),
      block_id: String(it.block_id),
      sort_order: Number(it.sort_order ?? 0),
      title: String(it.title || ''),
      subtitle: String(it.subtitle || ''),
      body: String(it.body || ''),
      media_url: String(it.media_url || ''),
      cta_label: String(it.cta_label || ''),
      cta_url: String(it.cta_url || ''),
      meta: safeJsonParse<Record<string, any>>(it.meta_json, {}),
      is_active: Number(it.is_active ?? 1),
      updated_at: String(it.updated_at || ''),
    }));

    const validTypes: CmsBlockType[] = ['slider', 'testimonials', 'faq', 'grid'];
    const blockType = validTypes.includes(row.block_type) ? (row.block_type as CmsBlockType) : 'grid';

    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title || ''),
      block_type: blockType,
      config: safeJsonParse<Record<string, any>>(row.config_json, {}),
      is_active: Number(row.is_active ?? 1),
      updated_at: String(row.updated_at || ''),
      items,
    };
  } catch {
    return null;
  }
}

export async function getCmsFormBySlug(
  slug: string,
  options: { includeInactive?: boolean; includeWebhook?: boolean } = {}
): Promise<CmsFormRecord | null> {
  try {
    const db = (env as any)?.DB;
    if (!db) return null;
    const clean = normalizeSlug(slug);
    if (!clean) return null;

    const sql = options.includeInactive
      ? `SELECT id, slug, title, fields_json, submit_label, success_message, webhook_url, is_active, updated_at FROM cms_forms WHERE slug = ? LIMIT 1`
      : `SELECT id, slug, title, fields_json, submit_label, success_message, webhook_url, is_active, updated_at FROM cms_forms WHERE slug = ? AND is_active = 1 LIMIT 1`;

    const row = await db.prepare(sql).bind(clean).first();
    if (!row) return null;

    const parsedFields = safeJsonParse<any>(row.fields_json, []);
    const fields: CmsFormField[] = Array.isArray(parsedFields)
      ? parsedFields
      : Array.isArray(parsedFields?.fields)
      ? parsedFields.fields
      : [];
    const honeypotEnabled =
      typeof parsedFields?.honeypot === 'boolean' ? parsedFields.honeypot : true;

    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title || ''),
      fields,
      honeypot_enabled: honeypotEnabled,
      submit_label: String(row.submit_label || 'Submit'),
      success_message: String(row.success_message || 'Thank you! Your submission has been received.'),
      ...(options.includeWebhook ? { webhook_url: String(row.webhook_url || '') } : {}),
      is_active: Number(row.is_active ?? 1),
      updated_at: String(row.updated_at || ''),
    };
  } catch {
    return null;
  }
}
