import { env } from 'cloudflare:workers';
import { getMenu } from 'emdash';
import dryRunSeed from '../data/dry-run-seed.json';
import { autoEmbedYouTubeLinks } from './videoEmbed';

export interface NavLink {
  label: string;
  href: string;
  children?: NavLink[];
}

const DEFAULT_NAV_ITEMS: NavLink[] = [
  { label: 'होम', href: '/' },
  { label: 'बीकानेर', href: '/category/bikaner' },
  { label: 'राजस्थान', href: '/category/rajasthan' },
  { label: 'राजनीति', href: '/category/bikaner-politics' },
  { label: 'धर्म', href: '/category/bikaner-dharma' },
  { label: 'व्यापार', href: '/category/bikaner-business' },
  { label: 'खेल', href: '/category/bikaner-sports' },
  { label: 'टेक & शिक्षा', href: '/category/science-tech' },
];

function mapMenuItems(items: any[]): NavLink[] {
  return (items ?? [])
    .filter((item: any) => item?.label && item?.url)
    .map((item: any) => {
      const children = Array.isArray(item.children) ? mapMenuItems(item.children) : [];
      return {
        label: String(item.label),
        href: String(item.url),
        ...(children.length > 0 ? { children } : {}),
      };
    });
}

export async function getPrimaryMenu(): Promise<NavLink[]> {
  try {
    const db = (env as any)?.DB ?? null;
    if (db) {
      const menuRow = await db
        .prepare(`SELECT id FROM _emdash_menus WHERE name = 'primary' LIMIT 1`)
        .first();
      if (menuRow?.id) {
        const res = await db
          .prepare(
            `SELECT id, label, custom_url, parent_id
             FROM _emdash_menu_items
             WHERE menu_id = ?
             ORDER BY sort_order ASC, created_at ASC`
          )
          .bind(menuRow.id)
          .all();
        const rows = (res?.results || []) as {
          id: string;
          label: string;
          custom_url: string | null;
          parent_id: string | null;
        }[];
        const validRows = rows.filter((r) => r.label && r.custom_url);
        if (validRows.length > 0) {
          const childrenByParent = new Map<string, NavLink[]>();
          const topLevel: { id: string; link: NavLink }[] = [];
          for (const r of validRows) {
            const link: NavLink = { label: String(r.label), href: String(r.custom_url) };
            if (r.parent_id) {
              const arr = childrenByParent.get(r.parent_id) ?? [];
              arr.push(link);
              childrenByParent.set(r.parent_id, arr);
            } else {
              topLevel.push({ id: r.id, link });
            }
          }
          return topLevel.map(({ id, link }) => {
            const children = childrenByParent.get(id);
            return children && children.length > 0 ? { ...link, children } : link;
          });
        }
      }
    }
    const menu = await getMenu('primary');
    const mapped = mapMenuItems(menu?.items ?? []);
    return mapped.length > 0 ? mapped : DEFAULT_NAV_ITEMS;
  } catch {
    return DEFAULT_NAV_ITEMS;
  }
}

export interface Desk {
  id: string;
  name_hi: string;
  name_en: string;
  slug: string;
  description: string;
  sort_order: number;
  legacy_wp_cat_ids: number[];
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  dek: string;
  body_html: string;
  published_at: string;
  updated_at: string;
  year: string;
  month: string;
  day: string;
  legacy_wp_id: number;
  legacy_permalink: string;
  is_breaking: boolean;
  is_featured: boolean;
  desk_slug: string;
  desk_name?: string;
  desk_name_hi: string;
  tags: { name: string; slug: string }[];
  author_name: string;
  author_slug: string;
  featured_image_url: string;
  featured_image_alt: string;
  featured_image_caption?: string;
}

export const CANONICAL_DESKS: Desk[] = [
  {
    id: 'desk-bikaner',
    name_hi: 'बीकानेर',
    name_en: 'Bikaner',
    slug: 'bikaner',
    description: 'बीकानेर शहर, नगर निगम, प्रशासन और स्थानीय जनजीवन की प्रमुख खबरें।',
    sort_order: 1,
    legacy_wp_cat_ids: [56, 1],
  },
  {
    id: 'desk-rajasthan',
    name_hi: 'राजस्थान',
    name_en: 'Rajasthan',
    slug: 'rajasthan',
    description: 'राजस्थान प्रदेश, जयपुर, जोधपुर, उदयपुर, कोटा और क्षेत्रीय समाचार।',
    sort_order: 2,
    legacy_wp_cat_ids: [61, 73, 74, 75, 76, 590],
  },
  {
    id: 'desk-politics',
    name_hi: 'राजनीति',
    name_en: 'Politics',
    slug: 'bikaner-politics',
    description: 'बीकानेर और राजस्थान की राजनीतिक हलचल, चुनाव और नीति-निर्णय।',
    sort_order: 3,
    legacy_wp_cat_ids: [57, 85, 190],
  },
  {
    id: 'desk-dharma',
    name_hi: 'धर्म',
    name_en: 'Dharma & Culture',
    slug: 'bikaner-dharma',
    description: 'बीकानेर की धार्मिक परंपराएं, कथा महोत्सव, मंदिर और सांस्कृतिक आयोजन।',
    sort_order: 4,
    legacy_wp_cat_ids: [60],
  },
  {
    id: 'desk-business',
    name_hi: 'व्यापार',
    name_en: 'Business & Agriculture',
    slug: 'bikaner-business',
    description: 'बीकानेर व्यापार जगत, निवेश, उद्योग और कृषि समाचार।',
    sort_order: 5,
    legacy_wp_cat_ids: [59, 83, 219],
  },
  {
    id: 'desk-sports',
    name_hi: 'खेल',
    name_en: 'Sports',
    slug: 'bikaner-sports',
    description: 'बीकानेर खेल जगत, क्रिकेट, एथलेटिक्स और राज्य स्तरीय प्रतियोगिताएं।',
    sort_order: 6,
    legacy_wp_cat_ids: [58, 62, 68, 70, 71],
  },
  {
    id: 'desk-tech-edu',
    name_hi: 'टेक & शिक्षा',
    name_en: 'Tech & Education',
    slug: 'science-tech',
    description: 'विज्ञान, तकनीक, डिजिटल नवाचार और शिक्षा जगत की खबरें।',
    sort_order: 7,
    legacy_wp_cat_ids: [64, 65, 209],
  },
  {
    id: 'desk-lifestyle',
    name_hi: 'भारत & अन्य',
    name_en: 'National & Lifestyle',
    slug: 'lifestyle',
    description: 'राष्ट्रीय समाचार, अपराध, कहीसुनी और जनसरोकार के मुद्दे।',
    sort_order: 8,
    legacy_wp_cat_ids: [63, 110, 86],
  },
];

export const LEGACY_CATEGORY_REDIRECTS: Record<string, string> = {
  blog: '/category/bikaner',
  sports: '/category/bikaner-sports',
  cricket: '/category/bikaner-sports',
  'asian-games': '/category/bikaner-sports',
  athaletics: '/category/bikaner-sports',
  'bikaner-religion': '/category/bikaner-dharma',
  'bikaner-sports-world': '/category/bikaner-sports',
  'bikaner-business-world': '/category/bikaner-business',
  technology: '/category/science-tech',
  'राजस्थान': '/category/rajasthan',
  'जयपुर': '/category/rajasthan',
  'जोधपुर': '/category/rajasthan',
  'उदयपुर': '/category/rajasthan',
  'कोटा': '/category/rajasthan',
  'नहरबंदी': '/category/rajasthan',
  'चुनाव-2023': '/category/bikaner-politics',
  'राजनीति': '/category/bikaner-politics',
  'टेक-न्यूज़': '/category/science-tech',
  'शिक्षा': '/category/science-tech',
  'निवेश': '/category/bikaner-business',
  'कृषि': '/category/bikaner-business',
  'भारत': '/category/lifestyle',
  'क्राइम': '/category/lifestyle',
  'कहीसुनी': '/category/lifestyle',
};

function getD1(): any {
  try {
    return (env as any)?.DB ?? null;
  } catch {
    return null;
  }
}

function escapeHtml(str = ''): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function portableTextToHtml(blocks: any[]): string {
  const out: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const b of blocks) {
    if (!b || typeof b !== 'object') continue;

    if (b._type === 'image') {
      closeList();
      const url = b.asset?.url || b.asset?.src || (b.asset?._ref ? `/_emdash/api/media/file/${b.asset._ref}` : '');
      if (url) {
        out.push(`<p><img src="${escapeHtml(String(url))}" alt="${escapeHtml(String(b.alt || ''))}" loading="lazy" /></p>`);
      }
      continue;
    }

    if (b._type === 'block') {
      const markDefs = Array.isArray(b.markDefs) ? b.markDefs : [];
      const children = Array.isArray(b.children) ? b.children : [];
      const inner = children
        .map((c: any) => {
          let txt = escapeHtml(String(c?.text ?? '')).replace(/\n/g, '<br />');
          const marks: string[] = Array.isArray(c?.marks) ? c.marks : [];
          for (const mk of marks) {
            if (mk === 'strong') txt = `<strong>${txt}</strong>`;
            else if (mk === 'em') txt = `<em>${txt}</em>`;
            else if (mk === 'code') txt = `<code>${txt}</code>`;
            else if (mk === 'strike-through') txt = `<del>${txt}</del>`;
            else {
              const def = markDefs.find((d: any) => d?._key === mk);
              if (def?._type === 'link' && def?.href) {
                txt = `<a href="${escapeHtml(String(def.href))}" target="_blank" rel="noopener noreferrer">${txt}</a>`;
              }
            }
          }
          return txt;
        })
        .join('');

      if (b.listItem) {
        if (!inList) {
          out.push('<ul>');
          inList = true;
        }
        out.push(`<li>${inner}</li>`);
        continue;
      }

      closeList();
      const style = String(b.style || 'normal');
      if (style === 'h1' || style === 'h2') out.push(`<h2>${inner}</h2>`);
      else if (style === 'h3' || style === 'h4') out.push(`<h3>${inner}</h3>`);
      else if (style === 'blockquote') out.push(`<blockquote>${inner}</blockquote>`);
      else if (inner.trim()) out.push(`<p>${inner}</p>`);
    }
  }

  closeList();
  return out.join('\n');
}

function resolveFeaturedImage(row: any): { url: string; alt: string } {
  const fallbackAlt = String(row.media_alt || row.title || '');
  if (row.media_storage_key) {
    return {
      url: `/_emdash/api/media/file/${row.media_storage_key}`,
      alt: fallbackAlt,
    };
  }
  const raw = typeof row.featured_image === 'string' ? row.featured_image.trim() : '';
  if (!raw) return { url: '', alt: fallbackAlt };
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const url = String(
        parsed?.src ||
          parsed?.url ||
          (parsed?.storageKey ? `/_emdash/api/media/file/${parsed.storageKey}` : '')
      );
      return {
        url,
        alt: String(parsed?.alt || fallbackAlt),
      };
    } catch {
      return { url: '', alt: fallbackAlt };
    }
  }
  if (/^(https?:\/\/|\/)/i.test(raw)) {
    return { url: raw, alt: fallbackAlt };
  }
  return { url: '', alt: fallbackAlt };
}

function mapD1RowToArticle(row: any, index: number, tags: { name: string; slug: string }[]): Article {
  const pub = String(row.published_at ?? '2026-12-03T00:00:00');
  const [datePart] = pub.split('T');
  const [year = '2026', month = '12', day = '03'] = datePart.split('-');
  let bodyHtml = '';
  let legacyWpId = 0;
  let legacyPermalink = '';
  if (row.content !== undefined && row.content !== null) {
    try {
      const parsed = typeof row.content === 'string' ? JSON.parse(row.content) : row.content;
      if (Array.isArray(parsed)) {
        bodyHtml = portableTextToHtml(parsed);
      } else {
        bodyHtml = String(parsed?.html ?? '');
        legacyWpId = Number(parsed?.legacy_wp_id ?? 0);
        legacyPermalink = String(parsed?.legacy_permalink ?? '');
      }
    } catch {
      bodyHtml = String(row.content ?? '');
    }
  }

  let rawSlug = String(row.desk_slug ?? '');
  let rawName = row.desk_name_hi ? String(row.desk_name_hi) : '';
  if (!rawSlug && typeof row.desk_pair === 'string' && row.desk_pair) {
    const sepIdx = row.desk_pair.indexOf('\t');
    if (sepIdx !== -1) {
      rawSlug = row.desk_pair.slice(0, sepIdx);
      rawName = row.desk_pair.slice(sepIdx + 1);
    } else {
      rawSlug = row.desk_pair;
    }
  }

  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    slug: String(row.slug ?? ''),
    dek: String(row.excerpt ?? ''),
    body_html: bodyHtml ? autoEmbedYouTubeLinks(bodyHtml) : '',
    published_at: pub,
    updated_at: String(row.updated_at ?? pub),
    year,
    month,
    day,
    legacy_wp_id: legacyWpId,
    legacy_permalink: legacyPermalink,
    is_breaking: index < 4,
    is_featured: index === 0,
    desk_slug: rawSlug || 'bikaner',
    desk_name_hi: rawName || 'बीकानेर',
    tags,
    author_name: String(row.author_name ?? 'Mahesh Bhadani'),
    author_slug: String(row.author_slug ?? 'mahesh'),
    ...(() => {
      const img = resolveFeaturedImage(row);
      return {
        featured_image_url: img.url,
        featured_image_alt: img.alt,
      };
    })(),
  };
}

export async function getAllDesks(): Promise<Desk[]> {
  return CANONICAL_DESKS;
}

export async function getAllArticles(limit = 100): Promise<Article[]> {
  const db = getD1();
  if (db) {
    try {
      const { results } = await db
        .prepare(
          `SELECT
             p.id, p.slug, p.title, p.excerpt, p.published_at, p.updated_at, p.featured_image,
             m.storage_key AS media_storage_key, m.alt AS media_alt,
             b.display_name AS author_name, b.slug AS author_slug,
             (SELECT t.slug || char(9) || t.label FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
              WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category' LIMIT 1) AS desk_pair
           FROM ec_posts p
           LEFT JOIN media m ON m.id = p.featured_image
           LEFT JOIN _emdash_bylines b ON b.id = p.primary_byline_id
           WHERE p.status = 'published' AND p.deleted_at IS NULL
           ORDER BY p.published_at DESC
           LIMIT ?`
        )
        .bind(limit)
        .all();

      if (results && results.length > 0) {
        return results.map((r: any, idx: number) => mapD1RowToArticle(r, idx, []));
      }
    } catch {
      // Fallback to dry-run seed
    }
  }

  const seedArticles = ((dryRunSeed as any)?.articles ?? []) as Article[];
  return [...seedArticles].sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export async function getArticlesByDesk(deskSlug: string, limit = 60): Promise<Article[]> {
  const db = getD1();
  if (db) {
    try {
      const { results } = await db
        .prepare(
          `WITH matched_tax AS (
             SELECT id, slug, label
             FROM taxonomies
             WHERE name = 'category' AND slug = ?
           )
           SELECT
             p.id, p.slug, p.title, p.excerpt, p.published_at, p.updated_at, p.featured_image,
             m.storage_key AS media_storage_key, m.alt AS media_alt,
             b.display_name AS author_name, b.slug AS author_slug,
             t.slug AS desk_slug, t.label AS desk_name_hi
           FROM matched_tax t
           JOIN content_taxonomies ct ON ct.taxonomy_id = t.id AND ct.collection = 'posts'
           JOIN ec_posts p ON p.id = ct.entry_id
           LEFT JOIN media m ON m.id = p.featured_image
           LEFT JOIN _emdash_bylines b ON b.id = p.primary_byline_id
           WHERE p.status = 'published' AND p.deleted_at IS NULL
           ORDER BY p.published_at DESC
           LIMIT ?`
        )
        .bind(deskSlug, limit)
        .all();

      if (results && results.length > 0) {
        return results.map((r: any, idx: number) => mapD1RowToArticle(r, idx, []));
      }
    } catch {
      // Fallback
    }
  }
  const all = await getAllArticles(200);
  return all.filter((a) => a.desk_slug === deskSlug);
}

export async function getArticleByDateAndSlug(
  year: string,
  month: string,
  day: string,
  slug: string
): Promise<Article | undefined> {
  const db = getD1();
  if (db) {
    try {
      const prefix = `${year}-${month}-${day}%`;
      const row = await db
        .prepare(
          `SELECT
             p.id, p.slug, p.title, p.excerpt, p.content, p.published_at, p.updated_at, p.featured_image,
             m.storage_key AS media_storage_key, m.alt AS media_alt,
             b.display_name AS author_name, b.slug AS author_slug,
             (SELECT t.slug FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
              WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category' LIMIT 1) AS desk_slug,
             (SELECT t.label FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
              WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category' LIMIT 1) AS desk_name_hi
           FROM ec_posts p
           LEFT JOIN media m ON m.id = p.featured_image
           LEFT JOIN _emdash_bylines b ON b.id = p.primary_byline_id
           WHERE p.slug = ? AND p.published_at LIKE ? AND p.status = 'published'
           LIMIT 1`
        )
        .bind(slug, prefix)
        .first();

      if (row) {
        const tagRes = await db
          .prepare(
            `SELECT t.label AS name, t.slug
             FROM content_taxonomies ct
             JOIN taxonomies t ON t.id = ct.taxonomy_id
             WHERE ct.collection = 'posts' AND ct.entry_id = ? AND t.name = 'post_tag'`
          )
          .bind(row.id)
          .all();
        const tags = (tagRes?.results ?? []).map((t: any) => ({
          name: String(t.name),
          slug: String(t.slug),
        }));
        return mapD1RowToArticle(row, 0, tags);
      }
    } catch {
      // Fallback
    }
  }

  const all = await getAllArticles(200);
  return all.find((a) => a.year === year && a.month === month && a.day === day && a.slug === slug);
}

export async function getArticleBySlug(slug: string): Promise<Article | undefined> {
  const db = getD1();
  if (db) {
    try {
      const row = await db
        .prepare(
          `SELECT
             p.id, p.slug, p.title, p.excerpt, p.content, p.published_at, p.updated_at, p.featured_image,
             m.storage_key AS media_storage_key, m.alt AS media_alt,
             b.display_name AS author_name, b.slug AS author_slug,
             (SELECT t.slug FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
              WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category' LIMIT 1) AS desk_slug,
             (SELECT t.label FROM content_taxonomies ct JOIN taxonomies t ON t.id = ct.taxonomy_id
              WHERE ct.collection = 'posts' AND ct.entry_id = p.id AND t.name = 'category' LIMIT 1) AS desk_name_hi
           FROM ec_posts p
           LEFT JOIN media m ON m.id = p.featured_image
           LEFT JOIN _emdash_bylines b ON b.id = p.primary_byline_id
           WHERE p.slug = ? AND p.status = 'published'
           ORDER BY COALESCE(p.published_at, p.updated_at, p.created_at) DESC
           LIMIT 1`
        )
        .bind(slug)
        .first();

      if (row) {
        return mapD1RowToArticle(row, 0, []);
      }
    } catch {
      // Fallback
    }
  }

  const all = await getAllArticles(200);
  return all.find((a) => a.slug === slug);
}

export function formatHindiDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('hi-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function articleUrl(a: Pick<Article, 'year' | 'month' | 'day' | 'slug'>): string {
  return `/${a.year}/${a.month}/${a.day}/${a.slug}/`;
}
