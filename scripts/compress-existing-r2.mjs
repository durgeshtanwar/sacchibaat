#!/usr/bin/env node
/**
 * Batch-compress oversized legacy JPEG/PNG objects in Cloudflare R2 (sacchi-baat-media)
 * to WebP (max width 1600px, quality 82) while preserving existing storage_key URLs.
 *
 * Usage:
 *   node scripts/compress-existing-r2.mjs               # dry-run (lists candidates)
 *   node scripts/compress-existing-r2.mjs --apply       # downloads, converts, re-uploads & updates D1
 *   node scripts/compress-existing-r2.mjs --local --apply --min-kb=100 --limit=20
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');

const DB_NAME = 'sacchi-baat-db';
const BUCKET_NAME = 'sacchi-baat-media';

function parseArgs(argv) {
  const opts = {
    apply: false,
    local: false,
    minKb: 250,
    limit: 50,
    maxWidth: 1600,
    quality: 82,
  };
  for (const arg of argv) {
    if (arg === '--apply') opts.apply = true;
    else if (arg === '--local') opts.local = true;
    else if (arg.startsWith('--min-kb=')) opts.minKb = Number(arg.split('=')[1]) || 250;
    else if (arg.startsWith('--limit=')) opts.limit = Number(arg.split('=')[1]) || 50;
    else if (arg.startsWith('--max-width=')) opts.maxWidth = Number(arg.split('=')[1]) || 1600;
    else if (arg.startsWith('--quality=')) opts.quality = Number(arg.split('=')[1]) || 82;
  }
  return opts;
}

async function runWrangler(args) {
  const { stdout } = await execFileAsync('npx', ['wrangler', ...args], {
    cwd: SITE_DIR,
    maxBuffer: 10 * 1024 * 1024,
  });
  return stdout;
}

async function d1Query(sql, isLocal) {
  const targetFlag = isLocal ? '--local' : '--remote';
  const out = await runWrangler(['d1', 'execute', DB_NAME, targetFlag, '--json', '--command', sql]);
  const parsed = JSON.parse(out);
  return parsed?.[0]?.results ?? [];
}

async function getImageDimensions(filePath) {
  const { stdout } = await execFileAsync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', filePath]);
  const wMatch = stdout.match(/pixelWidth:\s*(\d+)/);
  const hMatch = stdout.match(/pixelHeight:\s*(\d+)/);
  return {
    width: wMatch ? Number(wMatch[1]) : 0,
    height: hMatch ? Number(hMatch[1]) : 0,
  };
}

function sqlStr(v) {
  return `'${String(v ?? '').replace(/'/g, "''")}'`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const minBytes = Math.max(1, Math.round(opts.minKb * 1024));
  const targetFlag = opts.local ? '--local' : '--remote';

  console.log(`[compress-r2] Mode: ${opts.apply ? 'APPLY' : 'DRY-RUN'} (${opts.local ? 'local' : 'remote'})`);
  console.log(`[compress-r2] Threshold >= ${opts.minKb} KB, maxWidth=${opts.maxWidth}px, quality=${opts.quality}, limit=${opts.limit}`);

  const rows = await d1Query(
    `SELECT id, filename, mime_type, size, width, height, storage_key
     FROM media
     WHERE status = 'ready'
       AND lower(mime_type) IN ('image/jpeg', 'image/jpg', 'image/png')
       AND size >= ${minBytes}
     ORDER BY size DESC
     LIMIT ${opts.limit};`,
    opts.local
  );

  if (!rows.length) {
    console.log('[compress-r2] No oversized legacy JPEG/PNG media rows found.');
    return;
  }

  console.log(`[compress-r2] Found ${rows.length} candidate(s):`);
  let totalBefore = 0;
  let totalAfter = 0;
  let converted = 0;

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sb-r2-webp-'));
  try {
    for (const row of rows) {
      const kb = (Number(row.size || 0) / 1024).toFixed(1);
      if (!opts.apply) {
        console.log(`  - ${row.id} | ${row.storage_key} | ${row.mime_type} | ${kb} KB | ${row.filename}`);
        continue;
      }

      const inPath = path.join(tmpDir, `${row.id}.in`);
      const outPath = path.join(tmpDir, `${row.id}.webp`);
      try {
        await runWrangler([
          'r2', 'object', 'get', `${BUCKET_NAME}/${row.storage_key}`,
          '--file', inPath,
          targetFlag,
        ]);
        const inStat = await fs.stat(inPath);
        const dims = await getImageDimensions(inPath);
        const cwebpArgs = ['-q', String(opts.quality), '-mt'];
        if (dims.width > opts.maxWidth) {
          cwebpArgs.push('-resize', String(opts.maxWidth), '0');
        }
        cwebpArgs.push(inPath, '-o', outPath);
        await execFileAsync('cwebp', cwebpArgs);

        const outStat = await fs.stat(outPath);
        if (outStat.size >= inStat.size) {
          console.log(`  [skip] ${row.storage_key}: WebP (${outStat.size} B) >= original (${inStat.size} B)`);
          continue;
        }
        const outDims = await getImageDimensions(outPath);

        await runWrangler([
          'r2', 'object', 'put', `${BUCKET_NAME}/${row.storage_key}`,
          '--file', outPath,
          '--content-type', 'image/webp',
          targetFlag,
        ]);

        await d1Query(
          `UPDATE media
           SET mime_type = 'image/webp',
               size = ${outStat.size},
               width = ${outDims.width || row.width || 'NULL'},
               height = ${outDims.height || row.height || 'NULL'}
           WHERE id = ${sqlStr(row.id)};`,
          opts.local
        );

        totalBefore += inStat.size;
        totalAfter += outStat.size;
        converted += 1;
        console.log(
          `  [ok] ${row.storage_key}: ${(inStat.size / 1024).toFixed(1)} KB -> ${(outStat.size / 1024).toFixed(1)} KB (${outDims.width}x${outDims.height})`
        );
      } catch (err) {
        console.warn(`  [error] ${row.storage_key}: ${err.message}`);
      } finally {
        await fs.rm(inPath, { force: true }).catch(() => {});
        await fs.rm(outPath, { force: true }).catch(() => {});
      }
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  if (opts.apply) {
    const savedKb = ((totalBefore - totalAfter) / 1024).toFixed(1);
    const pct = totalBefore > 0 ? (((totalBefore - totalAfter) / totalBefore) * 100).toFixed(1) : '0.0';
    console.log(`[compress-r2] Converted ${converted}/${rows.length} file(s). Saved ${savedKb} KB (${pct}%).`);
  }
}

main().catch((err) => {
  console.error('[compress-r2] Fatal:', err);
  process.exit(1);
});
