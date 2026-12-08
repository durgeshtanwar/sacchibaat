import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { compressToWebpBuffer } from './lib/compress-image.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const WORK_DIR = path.join(SITE_DIR, '.wrangler', 'wp-migration');
const SQL_DIR = path.join(WORK_DIR, 'sql');
const STATE_FILE = path.join(WORK_DIR, 'state.json');

function getArg(name, fallback = '') {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
}

const WP_ORIGIN = getArg('wp-url').replace(/\/+$/, '');
const D1_NAME = getArg('d1');
const R2_BUCKET = getArg('r2');
const WP_AFTER = getArg('after', '');
const SKIP_MEDIA = process.argv.includes('--skip-media');

if (!WP_ORIGIN || !D1_NAME || !R2_BUCKET) {
  console.error('Usage: node scripts/migrate-wp.mjs --wp-url=https://example.com --d1=<db-name> --r2=<bucket-name> [--skip-media]');
  process.exit(1);
}

const WP_BASE = `${WP_ORIGIN}/wp-json/wp/v2`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

function sqlStr(val) {
  if (val === null || val === undefined) return 'NULL';
  return "'" + String(val).replace(/'/g, "''") + "'";
}

function decodeEntities(str = '') {
  return str
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s*\[&hellip;\]/g, '…')
    .replace(/&hellip;/g, '…')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&rsquo;/g, '’')
    .replace(/&lsquo;/g, '‘')
    .replace(/&rdquo;/g, '”')
    .replace(/&ldquo;/g, '“')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html = '') {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

let keyCounter = 0;
function nextKey(prefix = 'k') {
  keyCounter += 1;
  return `${prefix}${keyCounter.toString(36)}`;
}

function htmlToPortableText(html = '') {
  const blocks = [];
  const tokenRegex =
    /<(h[1-6]|blockquote|p|li|figure)[^>]*>([\s\S]*?)<\/\1>|<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let lastIndex = 0;
  let m;

  const pushTextBlock = (text, style = 'normal', listItem = null) => {
    const clean = text.trim();
    if (!clean) return;
    const block = {
      _type: 'block',
      _key: nextKey('b'),
      style,
      markDefs: [],
      children: [{ _type: 'span', _key: nextKey('s'), text: clean, marks: [] }],
    };
    if (listItem) {
      block.listItem = listItem;
      block.level = 1;
    }
    blocks.push(block);
  };

  const pushImageBlock = (url) => {
    if (!url) return;
    blocks.push({ _type: 'image', _key: nextKey('i'), asset: { _type: 'reference', _ref: '', url } });
  };

  while ((m = tokenRegex.exec(html)) !== null) {
    if (m.index > lastIndex) {
      const gap = stripTags(html.slice(lastIndex, m.index));
      if (gap) pushTextBlock(gap, 'normal');
    }
    lastIndex = tokenRegex.lastIndex;
    if (m[3]) {
      pushImageBlock(m[3]);
      continue;
    }
    const tag = m[1].toLowerCase();
    const inner = m[2];
    const imgMatches = [...inner.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)];
    const textContent = stripTags(inner);
    if (tag === 'h1' || tag === 'h2') pushTextBlock(textContent, 'h2');
    else if (tag.startsWith('h')) pushTextBlock(textContent, 'h3');
    else if (tag === 'blockquote') pushTextBlock(textContent, 'blockquote');
    else if (tag === 'li') pushTextBlock(textContent, 'normal', 'bullet');
    else pushTextBlock(textContent, 'normal');
    for (const im of imgMatches) pushImageBlock(im[1]);
  }
  if (lastIndex < html.length) {
    const tail = stripTags(html.slice(lastIndex));
    if (tail) pushTextBlock(tail, 'normal');
  }
  if (blocks.length === 0) pushTextBlock('', 'normal');
  return blocks;
}

function extractStorageKey(sourceUrl = '') {
  const m = sourceUrl.match(/\/wp-content\/uploads\/(.+?)(?:\?.*)?$/i);
  if (m) return decodeURIComponent(m[1]).replace(/^\/+/, '');
  try {
    return path.basename(new URL(sourceUrl).pathname) || 'unknown.bin';
  } catch {
    return 'unknown.bin';
  }
}

function rewriteBodyUrls(html = '') {
  const host = new URL(WP_ORIGIN).hostname.replace(/^www\./, '').replace(/\./g, '\\.');
  const rx = new RegExp(`https?://(?:www\\.)?${host}/wp-content/uploads/([^\\s"'<>]+)`, 'gi');
  return html.replace(rx, (_, rel) => `/_emdash/api/media/file/${rel}`);
}

async function fetchWithRetry(url, { asJson = true, retries = 4 } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${url}`);
        err.noRetry = res.status === 404 || res.status === 403;
        throw err;
      }
      if (asJson) {
        return {
          data: await res.json(),
          totalPages: Number(res.headers.get('X-WP-TotalPages') || '1'),
          total: Number(res.headers.get('X-WP-Total') || '0'),
        };
      }
      return {
        buf: Buffer.from(await res.arrayBuffer()),
        contentType: res.headers.get('content-type') || 'application/octet-stream',
      };
    } catch (err) {
      lastErr = err;
      if (err.noRetry || attempt === retries) break;
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastErr;
}

async function fetchAllPages(endpointPath, label) {
  const first = await fetchWithRetry(`${WP_BASE}${endpointPath}&page=1`);
  const all = [...first.data];
  console.log(`[${label}] Page 1/${first.totalPages} (total=${first.total})`);
  for (let page = 2; page <= first.totalPages; page++) {
    const res = await fetchWithRetry(`${WP_BASE}${endpointPath}&page=${page}`);
    all.push(...res.data);
  }
  return all;
}

async function executeSqlBatches(prefix, statements, batchSize = 50) {
  for (let i = 0; i < statements.length; i += batchSize) {
    const chunk = statements.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const file = path.join(SQL_DIR, `${prefix}-${String(batchNum).padStart(3, '0')}.sql`);
    await fs.writeFile(file, chunk.join('\n') + '\n', 'utf-8');
    await execFileAsync(
      'npx',
      ['wrangler', 'd1', 'execute', D1_NAME, '--remote', '--file', file],
      { cwd: SITE_DIR, maxBuffer: 20 * 1024 * 1024 }
    );
    console.log(`[D1:${prefix}] Batch ${batchNum}/${Math.ceil(statements.length / batchSize)}`);
  }
}

async function main() {
  await fs.mkdir(SQL_DIR, { recursive: true });
  let state = { uploadedKeys: {}, uploadedMeta: {} };
  try { state = JSON.parse(await fs.readFile(STATE_FILE, 'utf-8')); } catch {}
  state.uploadedMeta = state.uploadedMeta || {};

  const postsQuery = WP_AFTER
    ? `/posts?per_page=100&_embed&after=${encodeURIComponent(WP_AFTER)}`
    : '/posts?per_page=100&_embed';

  const [posts, categories] = await Promise.all([
    fetchAllPages(postsQuery, 'posts'),
    fetchAllPages('/categories?per_page=100', 'categories'),
  ]);

  let mediaItems = [];
  if (WP_AFTER) {
    const mediaMap = new Map();
    for (const p of posts) {
      const fm = p._embedded?.['wp:featuredmedia']?.[0];
      if (fm?.id && fm?.source_url) mediaMap.set(fm.source_url, fm);
      const html = String(p.content?.rendered || '');
      for (const m of html.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)) {
        const src = m[1];
        if (src && src.includes('/wp-content/uploads/') && !mediaMap.has(src)) {
          mediaMap.set(src, { id: `inline-${mediaMap.size}`, source_url: src, mime_type: 'image/jpeg', alt_text: '' });
        }
      }
    }
    mediaItems = [...mediaMap.values()];
    console.log(`[media] Scoped to ${mediaItems.length} featured + inline images for ${posts.length} posts.`);
  } else {
    mediaItems = await fetchAllPages('/media?per_page=100', 'media');
  }

  const cleanCats = categories.filter((c) => Number(c.count || 0) > 0 && !/casino|slotsgem|spiele/i.test(c.slug || ''));
  const deskStmts = cleanCats.map((c, idx) =>
    `INSERT OR REPLACE INTO taxonomies (id, name, slug, label, locale, translation_group, sort_order) VALUES (${sqlStr('wp-cat-' + c.id)}, 'category', ${sqlStr(decodeURIComponent(c.slug))}, ${sqlStr(decodeEntities(c.name))}, 'hi', ${sqlStr('wp-cat-' + c.id)}, ${idx + 1});`
  );
  if (deskStmts.length > 0) await executeSqlBatches('desks', deskStmts, 50);

  const authorMap = new Map();
  for (const p of posts) {
    const a = p._embedded?.author?.[0];
    if (a?.id) {
      authorMap.set(a.id, { id: `wp-author-${a.id}`, slug: String(a.slug || `author-${a.id}`), name: String(a.name || 'Editorial Desk') });
    }
  }
  const authorStmts = [...authorMap.values()].map(
    (a) => `INSERT OR REPLACE INTO _emdash_bylines (id, slug, display_name, bio, is_guest, locale) VALUES (${sqlStr(a.id)}, ${sqlStr(a.slug)}, ${sqlStr(a.name)}, '', 0, 'hi');`
  );
  if (authorStmts.length > 0) await executeSqlBatches('authors', authorStmts, 50);

  if (!SKIP_MEDIA) {
    let idx = 0;
    const worker = async () => {
      while (idx < mediaItems.length) {
        const m = mediaItems[idx++];
        const key = extractStorageKey(m.source_url);
        if (!m.source_url || state.uploadedKeys[key]) continue;
        try {
          const { buf, contentType } = await fetchWithRetry(m.source_url, { asJson: false, retries: 3 });
          const opt = await compressToWebpBuffer(buf, key, m.mime_type || contentType);
          const tmp = path.join(os.tmpdir(), `wp-${Date.now()}-${Math.random().toString(36).slice(2)}`);
          await fs.writeFile(tmp, opt.buf);
          try {
            await execFileAsync('npx', ['wrangler', 'r2', 'object', 'put', `${R2_BUCKET}/${opt.key}`, '--file', tmp, '--content-type', opt.mimeType, '--remote'], { cwd: SITE_DIR });
            state.uploadedKeys[key] = opt.finalBytes;
            state.uploadedKeys[opt.key] = opt.finalBytes;
            state.uploadedMeta[key] = { key: opt.key, mimeType: opt.mimeType, size: opt.finalBytes };
          } finally {
            await fs.unlink(tmp).catch(() => {});
          }
        } catch (err) {
          console.warn(`[R2] Skip ${m.source_url}: ${err.message}`);
        }
      }
    };
    await Promise.all(Array.from({ length: 8 }, () => worker()));
    await fs.writeFile(STATE_FILE, JSON.stringify(state), 'utf-8');
  }

  const mediaStmts = mediaItems
    .filter((m) => state.uploadedKeys[extractStorageKey(m.source_url)])
    .map((m) => {
      const origKey = extractStorageKey(m.source_url);
      const meta = state.uploadedMeta[origKey] || { key: origKey, mimeType: m.mime_type || 'image/jpeg', size: Number(state.uploadedKeys[origKey]) };
      const id = String(m.id).startsWith('inline-')
        ? `wp-inline-${crypto.createHash('sha256').update(meta.key).digest('hex').slice(0, 24)}`
        : `wp-media-${m.id}`;
      return `INSERT OR REPLACE INTO media (id, filename, mime_type, size, alt, storage_key, status, created_at) VALUES (${sqlStr(id)}, ${sqlStr(path.basename(meta.key))}, ${sqlStr(meta.mimeType)}, ${Number(meta.size)}, ${sqlStr(decodeEntities(m.alt_text || ''))}, ${sqlStr(meta.key)}, 'ready', ${sqlStr(m.date_gmt || new Date().toISOString())});`;
    });
  if (mediaStmts.length > 0) await executeSqlBatches('media', mediaStmts, 100);

  const mediaById = new Map(
    mediaItems
      .filter((m) => state.uploadedKeys[extractStorageKey(m.source_url)])
      .map((m) => {
        const origKey = extractStorageKey(m.source_url);
        const meta = state.uploadedMeta[origKey] || { key: origKey, mimeType: m.mime_type || 'image/jpeg', size: Number(state.uploadedKeys[origKey]) };
        return [
          `wp-media-${m.id}`,
          {
            id: `wp-media-${m.id}`,
            storage_key: meta.key,
            filename: path.basename(meta.key),
            mime_type: meta.mimeType,
            alt: decodeEntities(m.alt_text || ''),
          },
        ];
      })
  );
  const postStmts = [];
  const taxLinks = [];
  const bylineLinks = [];

  for (const p of posts) {
    const entryId = `wp-post-${p.id}`;
    const ptRaw = htmlToPortableText(rewriteBodyUrls(String(p.content?.rendered || '')));
    const pt = SKIP_MEDIA
      ? ptRaw
      : ptRaw
          .map((b) => {
            if (b?._type !== 'image') return b;
            const u = b.asset?.url || '';
            if (!u.startsWith('/_emdash/api/media/file/')) return null;
            const origKey = decodeURIComponent(u.replace('/_emdash/api/media/file/', '')).replace(/^\/+/, '');
            const meta = state.uploadedMeta[origKey];
            if (meta?.key) {
              b.asset.url = `/_emdash/api/media/file/${meta.key}`;
              return b;
            }
            return state.uploadedKeys[origKey] ? b : null;
          })
          .filter(Boolean);
    const bylineId = p.author ? `wp-author-${p.author}` : [...authorMap.values()][0]?.id ?? 'wp-author-1';
    const featuredId = p.featured_media ? `wp-media-${p.featured_media}` : null;
    const featuredMedia = featuredId ? mediaById.get(featuredId) : null;
    const featuredImageJson = featuredMedia
      ? JSON.stringify({
          id: featuredMedia.id,
          provider: 'local',
          src: `/_emdash/api/media/file/${featuredMedia.storage_key}`,
          filename: featuredMedia.filename || '',
          mimeType: featuredMedia.mime_type || 'image/jpeg',
          width: featuredMedia.width ?? 1200,
          height: featuredMedia.height ?? 800,
          alt: featuredMedia.alt || '',
          storageKey: featuredMedia.storage_key,
        })
      : null;
    postStmts.push(
      `INSERT OR REPLACE INTO ec_posts (id, slug, status, primary_byline_id, created_at, updated_at, published_at, locale, translation_group, title, featured_image, content, excerpt) VALUES (${sqlStr(entryId)}, ${sqlStr(p.slug)}, 'published', ${sqlStr(bylineId)}, ${sqlStr(p.date)}, ${sqlStr(p.modified || p.date)}, ${sqlStr(p.date)}, 'hi', ${sqlStr(entryId)}, ${sqlStr(decodeEntities(p.title?.rendered || ''))}, ${sqlStr(featuredImageJson)}, ${sqlStr(JSON.stringify(pt))}, ${sqlStr(stripTags(p.excerpt?.rendered || ''))});`
    );
    const firstCat = p.categories?.[0];
    if (firstCat) {
      taxLinks.push(`INSERT OR REPLACE INTO content_taxonomies (collection, entry_id, taxonomy_id, status) VALUES ('posts', ${sqlStr(entryId)}, ${sqlStr('wp-cat-' + firstCat)}, 'published');`);
    }
    bylineLinks.push(`INSERT OR REPLACE INTO _emdash_content_bylines (id, collection_slug, content_id, byline_id, sort_order) VALUES (${sqlStr('bl-' + entryId)}, 'posts', ${sqlStr(entryId)}, ${sqlStr(bylineId)}, 0);`);
  }

  await executeSqlBatches('posts', postStmts, 50);
  if (taxLinks.length > 0) await executeSqlBatches('tax-links', taxLinks, 150);
  if (bylineLinks.length > 0) await executeSqlBatches('byline-links', bylineLinks, 150);
  console.log('Migration complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
