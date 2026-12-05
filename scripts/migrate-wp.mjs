import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const WORK_DIR = path.join(SITE_DIR, '.wrangler', 'wp-migration');
const SQL_DIR = path.join(WORK_DIR, 'sql');
const STATE_FILE = path.join(WORK_DIR, 'state.json');

const WP_BASE = 'https://sacchibaat.in/wp-json/wp/v2';
const D1_NAME = 'sacchi-baat-db';
const R2_BUCKET = 'sacchi-baat-media';

const DESKS = [
  { id: 'desk-bikaner', slug: 'bikaner', label: 'बीकानेर', sort: 1 },
  { id: 'desk-rajasthan', slug: 'rajasthan', label: 'राजस्थान', sort: 2 },
  { id: 'desk-politics', slug: 'bikaner-politics', label: 'राजनीति', sort: 3 },
  { id: 'desk-dharma', slug: 'bikaner-dharma', label: 'धर्म', sort: 4 },
  { id: 'desk-business', slug: 'bikaner-business', label: 'व्यापार', sort: 5 },
  { id: 'desk-sports', slug: 'bikaner-sports', label: 'खेल', sort: 6 },
  { id: 'desk-tech', slug: 'science-tech', label: 'टेक & शिक्षा', sort: 7 },
  { id: 'desk-lifestyle', slug: 'lifestyle', label: 'भारत & अन्य', sort: 8 },
];

const CAT_TO_DESK_ID = {
  56: 'desk-bikaner',
  1: 'desk-bikaner',
  61: 'desk-rajasthan',
  73: 'desk-rajasthan',
  74: 'desk-rajasthan',
  75: 'desk-rajasthan',
  76: 'desk-rajasthan',
  590: 'desk-rajasthan',
  57: 'desk-politics',
  85: 'desk-politics',
  190: 'desk-politics',
  60: 'desk-dharma',
  59: 'desk-business',
  83: 'desk-business',
  219: 'desk-business',
  58: 'desk-sports',
  62: 'desk-sports',
  68: 'desk-sports',
  70: 'desk-sports',
  71: 'desk-sports',
  64: 'desk-tech',
  65: 'desk-tech',
  209: 'desk-tech',
  63: 'desk-lifestyle',
  110: 'desk-lifestyle',
  86: 'desk-lifestyle',
};

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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

function stripHtml(html = '') {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '));
}

function resolveDeskId(catIds = []) {
  for (const id of catIds) {
    if (CAT_TO_DESK_ID[id] && id !== 1) return CAT_TO_DESK_ID[id];
  }
  for (const id of catIds) {
    if (CAT_TO_DESK_ID[id]) return CAT_TO_DESK_ID[id];
  }
  return 'desk-bikaner';
}

function extractStorageKey(sourceUrl = '') {
  const m = sourceUrl.match(/\/wp-content\/uploads\/(.+?)(?:\?.*)?$/i);
  if (m) return decodeURIComponent(m[1]).replace(/^\/+/, '');
  try {
    const u = new URL(sourceUrl);
    return path.basename(u.pathname) || 'unknown.bin';
  } catch {
    return 'unknown.bin';
  }
}

function rewriteBodyUrls(html = '') {
  return html.replace(
    /https?:\/\/(?:www\.)?sacchibaat\.in\/wp-content\/uploads\/([^\s"'<>]+)/gi,
    (_, rel) => `/_emdash/api/media/file/${rel}`
  );
}

async function fetchWithRetry(url, { asJson = true, retries = 4 } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${url}`);
        err.noRetry = res.status === 404 || res.status === 403;
        throw err;
      }
      if (asJson) {
        const totalPages = Number(res.headers.get('X-WP-TotalPages') || '1');
        const total = Number(res.headers.get('X-WP-Total') || '0');
        const data = await res.json();
        return { data, totalPages, total };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get('content-type') || 'application/octet-stream';
      return { buf, contentType };
    } catch (err) {
      lastErr = err;
      if (err.noRetry || attempt === retries) break;
      const waitMs = 800 * Math.pow(2, attempt - 1);
      await new Promise((r) => setTimeout(r, waitMs));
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
    if (page % 5 === 0 || page === first.totalPages) {
      console.log(`[${label}] Fetched page ${page}/${first.totalPages} (${all.length} items)`);
    }
  }
  return all;
}

async function runD1File(filePath) {
  await execFileAsync(
    'npx',
    ['wrangler', 'd1', 'execute', D1_NAME, '--remote', '--file', filePath],
    { cwd: SITE_DIR, maxBuffer: 20 * 1024 * 1024 }
  );
}

async function executeSqlBatches(prefix, statements, batchSize = 100) {
  for (let i = 0; i < statements.length; i += batchSize) {
    const chunk = statements.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(statements.length / batchSize);
    const file = path.join(SQL_DIR, `${prefix}-${String(batchNum).padStart(3, '0')}.sql`);
    await fs.writeFile(file, chunk.join('\n') + '\n', 'utf-8');
    await runD1File(file);
    console.log(`[D1:${prefix}] Executed batch ${batchNum}/${totalBatches} (${chunk.length} stmts)`);
  }
}

async function uploadToR2(storageKey, buf, mimeType) {
  const tmpFile = path.join(os.tmpdir(), `sb-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  await fs.writeFile(tmpFile, buf);
  try {
    await execFileAsync(
      'npx',
      [
        'wrangler',
        'r2',
        'object',
        'put',
        `${R2_BUCKET}/${storageKey}`,
        '--file',
        tmpFile,
        '--content-type',
        mimeType || 'application/octet-stream',
        '--remote',
      ],
      { cwd: SITE_DIR, maxBuffer: 10 * 1024 * 1024 }
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

async function loadState() {
  try {
    return JSON.parse(await fs.readFile(STATE_FILE, 'utf-8'));
  } catch {
    return { uploadedKeys: {} };
  }
}

async function saveState(state) {
  await fs.writeFile(STATE_FILE, JSON.stringify(state), 'utf-8');
}

async function main() {
  const skipMedia = process.argv.includes('--skip-media');
  await fs.mkdir(SQL_DIR, { recursive: true });
  const state = await loadState();

  // 1. Fetch all posts with _embed & all media
  console.log('=== Step 1: Fetching WP posts & media ===');
  const [posts, mediaItems] = await Promise.all([
    fetchAllPages('/posts?per_page=100&_embed', 'posts'),
    fetchAllPages('/media?per_page=100', 'media'),
  ]);
  console.log(`Total fetched: ${posts.length} posts, ${mediaItems.length} media items.`);

  // 2. Desks (8 canonical)
  const deskStmts = DESKS.map(
    (d) =>
      `INSERT OR REPLACE INTO taxonomies (id, name, slug, label, locale, sort_order) VALUES (${sqlStr(d.id)}, 'category', ${sqlStr(d.slug)}, ${sqlStr(d.label)}, 'hi', ${d.sort});`
  );
  await executeSqlBatches('desks', deskStmts, 50);

  // 3. Authors from _embedded.author
  const authorMap = new Map();
  const mediaById = new Map(mediaQueue.map((m) => [m.id, m]));

  for (const p of posts) {
    const a = p._embedded?.author?.[0];
    if (a && a.id) {
      authorMap.set(a.id, {
        id: `wp-author-${a.id}`,
        slug: String(a.slug || `author-${a.id}`),
        name: String(a.name || 'Mahesh Bhadani'),
        bio: String(a.description || ''),
      });
    }
  }
  if (!authorMap.has(2)) {
    authorMap.set(2, {
      id: 'wp-author-2',
      slug: 'mahesh',
      name: 'Mahesh Bhadani',
      bio: '',
    });
  }
  const authorStmts = [...authorMap.values()].map(
    (a) =>
      `INSERT OR REPLACE INTO _emdash_bylines (id, slug, display_name, bio, is_guest, locale) VALUES (${sqlStr(a.id)}, ${sqlStr(a.slug)}, ${sqlStr(a.name)}, ${sqlStr(a.bio)}, 0, 'hi');`
  );
  await executeSqlBatches('authors', authorStmts, 50);

  // 4. Media download + R2 upload + D1 media table
  const mediaQueue = [];
  const seenKeys = new Set();
  for (const m of mediaItems) {
    const sourceUrl = String(m.source_url || '');
    if (!sourceUrl) continue;
    const storageKey = extractStorageKey(sourceUrl);
    seenKeys.add(storageKey);
    mediaQueue.push({
      id: `wp-media-${m.id}`,
      filename: path.basename(storageKey),
      mime_type: String(m.mime_type || 'image/jpeg'),
      width: m.media_details?.width ?? null,
      height: m.media_details?.height ?? null,
      alt: decodeEntities(m.alt_text || ''),
      caption: stripHtml(m.caption?.rendered || ''),
      storage_key: storageKey,
      source_url: sourceUrl,
      created_at: String(m.date_gmt || new Date().toISOString()),
    });
  }

  // Also discover any inline upload URLs in posts not in /media
  const mediaById = new Map(mediaQueue.map((m) => [m.id, m]));

  for (const p of posts) {
    const html = String(p.content?.rendered || '');
    const matches = html.matchAll(/https?:\/\/(?:www\.)?sacchibaat\.in\/wp-content\/uploads\/([^\s"'<>]+)/gi);
    for (const match of matches) {
      const storageKey = decodeURIComponent(match[1]);
      if (!seenKeys.has(storageKey)) {
        seenKeys.add(storageKey);
        mediaQueue.push({
          id: `wp-inline-${Buffer.from(storageKey).toString('hex').slice(0, 16)}`,
          filename: path.basename(storageKey),
          mime_type: storageKey.endsWith('.png') ? 'image/png' : storageKey.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
          width: null,
          height: null,
          alt: '',
          caption: '',
          storage_key: storageKey,
          source_url: `https://sacchibaat.in/wp-content/uploads/${match[1]}`,
          created_at: String(p.date_gmt || new Date().toISOString()),
        });
      }
    }
  }

  console.log(`Total media items to sync to R2 & D1: ${mediaQueue.length}`);
  if (!skipMedia) {
    let idx = 0;
    let uploaded = 0;
    let failed = 0;
    const CONCURRENCY = 8;

    async function worker() {
      while (idx < mediaQueue.length) {
        const current = idx++;
        const item = mediaQueue[current];
        if (state.uploadedKeys[item.storage_key]) {
          item.size = state.uploadedKeys[item.storage_key];
          continue;
        }
        try {
          const { buf, contentType } = await fetchWithRetry(item.source_url, { asJson: false, retries: 3 });
          item.size = buf.byteLength;
          await uploadToR2(item.storage_key, buf, item.mime_type || contentType);
          state.uploadedKeys[item.storage_key] = buf.byteLength;
          uploaded++;
          if (uploaded % 25 === 0) {
            await saveState(state);
            console.log(`[R2] Uploaded ${uploaded} new (${current + 1}/${mediaQueue.length} processed, ${failed} failed)`);
          }
        } catch (err) {
          failed++;
          console.warn(`[R2] Skip ${item.source_url}: ${err.message}`);
        }
      }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
    await saveState(state);
    console.log(`[R2] Sync complete. New uploads: ${uploaded}, Failed/skipped: ${failed}`);
  }

  const mediaStmts = mediaQueue
    .filter((m) => state.uploadedKeys[m.storage_key] || m.size)
    .map(
      (m) =>
        `INSERT OR REPLACE INTO media (id, filename, mime_type, size, width, height, alt, caption, storage_key, status, created_at) VALUES (${sqlStr(m.id)}, ${sqlStr(m.filename)}, ${sqlStr(m.mime_type)}, ${Number(state.uploadedKeys[m.storage_key] || m.size || 0)}, ${m.width ?? 'NULL'}, ${m.height ?? 'NULL'}, ${sqlStr(m.alt)}, ${sqlStr(m.caption)}, ${sqlStr(m.storage_key)}, 'ready', ${sqlStr(m.created_at)});`
    );
  if (mediaStmts.length > 0) {
    await executeSqlBatches('media', mediaStmts, 100);
  }

  // 5. Normalized Tags + Posts + Relations
  const tagMap = new Map();
  const postStmts = [];
  const taxLinkStmts = [];
  const bylineLinkStmts = [];

  const mediaById = new Map(mediaQueue.map((m) => [m.id, m]));

  for (const p of posts) {
    const entryId = `wp-post-${p.id}`;
    const title = decodeEntities(p.title?.rendered || '');
    const slug = String(p.slug || `post-${p.id}`);
    const excerpt = stripHtml(p.excerpt?.rendered || '');
    const rewrittenHtml = rewriteBodyUrls(String(p.content?.rendered || ''));
    const contentJson = JSON.stringify({
      type: 'html',
      html: rewrittenHtml,
      legacy_wp_id: Number(p.id),
      legacy_permalink: String(p.link || ''),
    });
    const featuredMediaId = p.featured_media ? `wp-media-${p.featured_media}` : null;
    const featuredMedia = featuredMediaId ? mediaById.get(featuredMediaId) : null;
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
    const bylineId = p.author ? `wp-author-${p.author}` : 'wp-author-2';
    const pub = String(p.date || '2026-12-03T00:00:00');
    const mod = String(p.modified || pub);

    postStmts.push(
      `INSERT OR REPLACE INTO ec_posts (id, slug, status, primary_byline_id, created_at, updated_at, published_at, locale, translation_group, title, featured_image, content, excerpt) VALUES (${sqlStr(entryId)}, ${sqlStr(slug)}, 'published', ${sqlStr(bylineId)}, ${sqlStr(pub)}, ${sqlStr(mod)}, ${sqlStr(pub)}, 'hi', ${sqlStr(entryId)}, ${sqlStr(title)}, ${sqlStr(featuredImageJson)}, ${sqlStr(contentJson)}, ${sqlStr(excerpt)});`
    );

    const deskId = resolveDeskId(p.categories || []);
    taxLinkStmts.push(
      `INSERT OR REPLACE INTO content_taxonomies (collection, entry_id, taxonomy_id, status) VALUES ('posts', ${sqlStr(entryId)}, ${sqlStr(deskId)}, 'published');`
    );

    bylineLinkStmts.push(
      `INSERT OR REPLACE INTO _emdash_content_bylines (id, collection_slug, content_id, byline_id, sort_order) VALUES (${sqlStr('bl-' + entryId)}, 'posts', ${sqlStr(entryId)}, ${sqlStr(bylineId)}, 0);`
    );

    const termGroups = p._embedded?.['wp:term'] || [];
    const tagGroup = termGroups.find((g) => Array.isArray(g) && g[0]?.taxonomy === 'post_tag') || [];
    for (const t of tagGroup) {
      const tLabel = decodeEntities(t.name || '').replace(/^#+/, '').trim();
      const tSlug = String(t.slug || '').trim();
      if (tLabel.length > 0 && tLabel.length <= 40 && tSlug.length > 0) {
        const tid = `wp-tag-${t.id}`;
        tagMap.set(tid, { id: tid, slug: tSlug, label: tLabel });
        taxLinkStmts.push(
          `INSERT OR REPLACE INTO content_taxonomies (collection, entry_id, taxonomy_id, status) VALUES ('posts', ${sqlStr(entryId)}, ${sqlStr(tid)}, 'published');`
        );
      }
    }
  }

  const tagStmts = [...tagMap.values()].map(
    (t) =>
      `INSERT OR REPLACE INTO taxonomies (id, name, slug, label, locale, sort_order) VALUES (${sqlStr(t.id)}, 'post_tag', ${sqlStr(t.slug)}, ${sqlStr(t.label)}, 'hi', 0);`
  );

  if (tagStmts.length > 0) {
    await executeSqlBatches('tags', tagStmts, 100);
  }
  await executeSqlBatches('posts', postStmts, 50);
  await executeSqlBatches('tax-links', taxLinkStmts, 150);
  await executeSqlBatches('byline-links', bylineLinkStmts, 150);

  console.log('=== Migration Complete ===');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
