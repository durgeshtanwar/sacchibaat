import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { compressToWebpBuffer, toWebpKey } from './lib/compress-image.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const QA_DIR = path.resolve(SITE_DIR, '..', 'qa');
const BACKUP_DIR = path.join(SITE_DIR, '.wrangler', 'backups');
const WORK_DIR = path.join(SITE_DIR, '.wrangler', 'wp-migration');
const SQL_DIR = path.join(WORK_DIR, 'sql');

const WP_ORIGIN = 'https://nidarindia.com';
const D1_NAME = 'nidar-india-db';
const R2_BUCKET = 'nidar-india-media';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

const DRY_RUN = process.argv.includes('--dry-run');
const limitArg = process.argv.find((a) => a.startsWith('--limit='));
const LIMIT = limitArg ? Number(limitArg.slice(8)) : Infinity;

function sqlStr(val) {
  if (val === null || val === undefined) return 'NULL';
  return "'" + String(val).replace(/'/g, "''") + "'";
}

async function d1QueryJson(sql) {
  const { stdout } = await execFileAsync(
    'npx',
    ['wrangler', 'd1', 'execute', D1_NAME, '--remote', '--json', '--command', sql],
    { cwd: SITE_DIR, maxBuffer: 64 * 1024 * 1024 }
  );
  const parsed = JSON.parse(stdout);
  return parsed?.[0]?.results || [];
}

async function d1ExecBatches(prefix, statements, batchSize = 50) {
  if (statements.length === 0) return;
  await fs.mkdir(SQL_DIR, { recursive: true });
  for (let i = 0; i < statements.length; i += batchSize) {
    const batch = statements.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const file = path.join(SQL_DIR, `${prefix}-${batchNum}.sql`);
    await fs.writeFile(file, batch.join('\n'), 'utf-8');
    await execFileAsync(
      'npx',
      ['wrangler', 'd1', 'execute', D1_NAME, '--remote', '--yes', '--file', file],
      { cwd: SITE_DIR, maxBuffer: 32 * 1024 * 1024 }
    );
    console.log(`[D1:${prefix}] Batch ${batchNum}/${Math.ceil(statements.length / batchSize)}`);
  }
}

function toLegacyWpUrl(localOrWpUrl) {
  if (localOrWpUrl.startsWith('/_emdash/api/media/file/')) {
    const rel = localOrWpUrl.replace('/_emdash/api/media/file/', '');
    return `${WP_ORIGIN}/wp-content/uploads/${rel}`;
  }
  return localOrWpUrl;
}

function toStorageKey(localOrWpUrl) {
  if (localOrWpUrl.startsWith('/_emdash/api/media/file/')) {
    return decodeURIComponent(localOrWpUrl.replace('/_emdash/api/media/file/', '')).replace(/^\/+/, '');
  }
  const m = localOrWpUrl.match(/\/wp-content\/uploads\/(.+?)(?:\?.*)?$/i);
  if (m) return decodeURIComponent(m[1]).replace(/^\/+/, '');
  return path.basename(new URL(localOrWpUrl).pathname);
}

async function fetchImage(url) {
  const encoded = encodeURI(decodeURI(url));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(encoded, { headers: { 'User-Agent': UA }, signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status };
    const buf = Buffer.from(await res.arrayBuffer());
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    return { ok: true, status: res.status, buf, contentType };
  } catch (err) {
    return { ok: false, status: err.name === 'AbortError' ? 'TIMEOUT' : 'FETCH_ERROR' };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  console.log(`Mode: ${DRY_RUN ? 'DRY-RUN' : 'LIVE'}, Limit: ${Number.isFinite(LIMIT) ? LIMIT : 'ALL'}`);

  const [posts, mediaRows] = await Promise.all([
    d1QueryJson(`SELECT id, slug, content FROM ec_posts WHERE deleted_at IS NULL AND content LIKE '%"_type":"image"%' ORDER BY published_at DESC;`),
    d1QueryJson(`SELECT storage_key FROM media;`),
  ]);

  const existingKeys = new Set(mediaRows.map((r) => r.storage_key));

  // Only scope posts that actually have at least one missing image key
  const postsNeedingWork = [];
  const missingMap = new Map();

  for (const p of posts) {
    let blocks = [];
    try { blocks = JSON.parse(p.content); } catch { continue; }
    let hasMissing = false;
    for (const b of blocks) {
      if (b?._type !== 'image') continue;
      const u = b.asset?.url || b.asset?.src || '';
      if (!u) continue;
      const key = toStorageKey(u);
      const webpKey = toWebpKey(key);
      if (!existingKeys.has(key) && !existingKeys.has(webpKey)) {
        hasMissing = true;
      }
    }
    if (hasMissing) {
      postsNeedingWork.push(p);
      if (postsNeedingWork.length >= LIMIT) break;
    }
  }

  for (const p of postsNeedingWork) {
    const blocks = JSON.parse(p.content);
    for (const b of blocks) {
      if (b?._type !== 'image') continue;
      const u = b.asset?.url || b.asset?.src || '';
      if (!u) continue;
      const key = toStorageKey(u);
      const webpKey = toWebpKey(key);
      if (!existingKeys.has(key) && !existingKeys.has(webpKey)) {
        if (!missingMap.has(key)) {
          missingMap.set(key, { url: u, wpUrl: toLegacyWpUrl(u), key, slugs: new Set() });
        }
        missingMap.get(key).slugs.add(p.slug);
      }
    }
  }

  console.log(`Scoped posts needing work: ${postsNeedingWork.length}, Unique missing keys: ${missingMap.size}`);

  if (!DRY_RUN && postsNeedingWork.length > 0) {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const backupFile = path.join(BACKUP_DIR, `inline-images-backup-${Date.now()}.json`);
    await fs.writeFile(backupFile, JSON.stringify(postsNeedingWork, null, 2), 'utf-8');
    console.log(`[Backup] Saved ${postsNeedingWork.length} rows to ${backupFile}`);
  }

  const uploadedMediaStmts = [];
  const keyRewriteMap = new Map(); // origKey -> finalKey
  const deadKeys = new Set();
  const brokenLog = [];
  let rewritableCount = 0;
  let totalOrigBytes = 0;
  let totalFinalBytes = 0;

  const queue = [...missingMap.values()];
  let idx = 0;
  const worker = async () => {
    while (idx < queue.length) {
      const item = queue[idx++];
      const res = await fetchImage(item.wpUrl);
      if (!res.ok) {
        deadKeys.add(item.key);
        for (const slug of item.slugs) {
          brokenLog.push({ slug, originalUrl: item.wpUrl, status: res.status });
        }
        continue;
      }

      if (DRY_RUN) {
        rewritableCount++;
        continue;
      }

      const opt = await compressToWebpBuffer(res.buf, item.key, res.contentType);
      totalOrigBytes += opt.origBytes;
      totalFinalBytes += opt.finalBytes;
      keyRewriteMap.set(item.key, opt.key);

      if (Number.isFinite(LIMIT) && LIMIT <= 10) {
        console.log(
          `[Compress] ${item.key} -> ${opt.key} | ${(opt.origBytes / 1024).toFixed(1)} KB -> ${(opt.finalBytes / 1024).toFixed(1)} KB (saved ${(opt.savedBytes / 1024).toFixed(1)} KB)`
        );
      }

      const tmp = path.join(os.tmpdir(), `inline-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      await fs.writeFile(tmp, opt.buf);
      try {
        await execFileAsync(
          'npx',
          ['wrangler', 'r2', 'object', 'put', `${R2_BUCKET}/${opt.key}`, '--file', tmp, '--content-type', opt.mimeType, '--remote'],
          { cwd: SITE_DIR }
        );
        existingKeys.add(opt.key);
        rewritableCount++;
        const mediaId = `wp-inline-${crypto.createHash('sha256').update(opt.key).digest('hex').slice(0, 24)}`;
        uploadedMediaStmts.push(
          `INSERT OR IGNORE INTO media (id, filename, mime_type, size, alt, storage_key, status, created_at) VALUES (${sqlStr(mediaId)}, ${sqlStr(path.basename(opt.key))}, ${sqlStr(opt.mimeType)}, ${opt.finalBytes}, '', ${sqlStr(opt.key)}, 'ready', ${sqlStr(new Date().toISOString())});`
        );
      } finally {
        await fs.unlink(tmp).catch(() => {});
      }
    }
  };

  await Promise.all(Array.from({ length: 8 }, () => worker()));

  const savedBytes = totalOrigBytes - totalFinalBytes;
  console.log(
    `Result -> Uploaded: ${rewritableCount}, 404/Dead: ${deadKeys.size}, Orig: ${(totalOrigBytes / 1024).toFixed(1)} KB, Final: ${(totalFinalBytes / 1024).toFixed(1)} KB, Saved: ${(savedBytes / 1024).toFixed(1)} KB`
  );

  if (DRY_RUN) return;

  await d1ExecBatches('inline-media', uploadedMediaStmts, 100);

  // Rewrite PortableText URLs to compressed .webp keys & strip dead image blocks
  const postUpdateStmts = [];
  for (const p of postsNeedingWork) {
    let blocks = [];
    try { blocks = JSON.parse(p.content); } catch { continue; }
    let changed = false;
    const cleaned = blocks.filter((b) => {
      if (b?._type !== 'image') return true;
      const u = b.asset?.url || b.asset?.src || '';
      const key = toStorageKey(u);
      if (deadKeys.has(key)) {
        changed = true;
        return false;
      }
      const finalKey = keyRewriteMap.get(key) || (existingKeys.has(toWebpKey(key)) ? toWebpKey(key) : key);
      const targetUrl = `/_emdash/api/media/file/${finalKey}`;
      if (b.asset?.url !== targetUrl) {
        b.asset.url = targetUrl;
        changed = true;
      }
      return true;
    });

    if (changed) {
      postUpdateStmts.push(
        `UPDATE ec_posts SET content = ${sqlStr(JSON.stringify(cleaned))}, updated_at = ${sqlStr(new Date().toISOString())} WHERE id = ${sqlStr(p.id)};`
      );
    }
  }

  await d1ExecBatches('inline-posts-clean', postUpdateStmts, 50);

  await fs.mkdir(QA_DIR, { recursive: true });
  const brokenFile = path.join(QA_DIR, 'broken-inline-images.json');
  await fs.writeFile(brokenFile, JSON.stringify(brokenLog, null, 2), 'utf-8');
  console.log(`[Done] Updated ${postUpdateStmts.length} articles; logged ${brokenLog.length} broken refs to ${brokenFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
