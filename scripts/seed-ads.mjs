import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, '..');
const STATE_FILE = path.join(SITE_DIR, '.wrangler', 'wp-migration', 'state.json');
const SQL_FILE = path.join(SITE_DIR, '.wrangler', 'wp-migration', 'sql', 'ad-slots.sql');

const ACTIVE_WP_ADS = [
  { id: 'ad-1', title: 'Bikaner Sponsor 1', key: '2026/12/IMG-20261202-WA0004.jpg', placement: 'article_after_headline', order: 1 },
  { id: 'ad-2', title: 'Bikaner Sponsor 2', key: '2026/10/IMG-20260427-WA0021.jpg', placement: 'article_after_headline', order: 2 },
  { id: 'ad-3', title: 'Bikaner Sponsor 3', key: '2026/11/IMG-20261105-WA0002.jpg', placement: 'article_mid_body', order: 1 },
  { id: 'ad-4', title: 'Bikaner Sponsor 4', key: '2026/11/IMG-20261105-WA0001.jpg', placement: 'article_mid_body', order: 2 },
  { id: 'ad-5', title: 'Bikaner Sponsor 5', key: '2026/11/IMG-20261105-WA0003.jpg', placement: 'article_mid_body', order: 3 },
  { id: 'ad-6', title: 'Bikaner Sponsor 6', key: '2025/09/WhatsApp-Image-2025-09-01-at-16.05.52_7b7d3be0.jpg', placement: 'article_after_body', order: 1 },
  { id: 'ad-7', title: 'Bikaner Sponsor 7', key: '2024/04/WhatsApp-Image-2024-04-26-at-22.54.26_401efb1b.jpg', placement: 'article_after_body', order: 2 },
  { id: 'ad-8', title: 'Bikaner Sponsor 8', key: '2026/05/WhatsApp-Image-2026-05-09-at-19.12.48.jpeg', placement: 'sidebar_300x250', order: 1 },
  { id: 'ad-9', title: 'Bikaner Sponsor 9', key: '2026/04/WhatsApp-Image-2026-04-03-at-09.36.14.jpeg', placement: 'sidebar_300x250', order: 2 },
];

function sqlStr(v) {
  return "'" + String(v ?? '').replace(/'/g, "''") + "'";
}

async function main() {
  let state = { uploadedKeys: {} };
  try {
    state = JSON.parse(await fs.readFile(STATE_FILE, 'utf-8'));
  } catch {
    // ignore
  }

  for (const ad of ACTIVE_WP_ADS) {
    if (state.uploadedKeys[ad.key]) {
      console.log(`[R2] Already present: ${ad.key}`);
      continue;
    }
    const url = `https://sacchibaat.in/wp-content/uploads/${ad.key}`;
    console.log(`[R2] Fetching ${url} ...`);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) {
      console.warn(`[R2] Failed (${res.status}): ${url}`);
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const tmp = path.join(os.tmpdir(), `ad-${Date.now()}-${path.basename(ad.key)}`);
    await fs.writeFile(tmp, buf);
    try {
      await execFileAsync(
        'npx',
        [
          'wrangler',
          'r2',
          'object',
          'put',
          `sacchi-baat-media/${ad.key}`,
          '--file',
          tmp,
          '--content-type',
          ad.key.endsWith('.jpeg') || ad.key.endsWith('.jpg') ? 'image/jpeg' : 'image/png',
          '--remote',
        ],
        { cwd: SITE_DIR }
      );
      state.uploadedKeys[ad.key] = buf.byteLength;
      console.log(`[R2] Uploaded ${ad.key}`);
    } finally {
      await fs.unlink(tmp).catch(() => {});
    }
  }

  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true });
  await fs.writeFile(STATE_FILE, JSON.stringify(state), 'utf-8');

  const stmts = [
    `CREATE TABLE IF NOT EXISTS ad_slots (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      placement TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      target_url TEXT DEFAULT '',
      html_snippet TEXT DEFAULT '',
      desk_slug TEXT DEFAULT 'all',
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      starts_at TEXT DEFAULT NULL,
      ends_at TEXT DEFAULT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );`,
    ...ACTIVE_WP_ADS.map(
      (ad) =>
        `INSERT OR REPLACE INTO ad_slots (id, title, placement, image_url, target_url, html_snippet, desk_slug, is_active, sort_order) VALUES (${sqlStr(ad.id)}, ${sqlStr(ad.title)}, ${sqlStr(ad.placement)}, ${sqlStr('/_emdash/api/media/file/' + ad.key)}, '', '', 'all', 1, ${ad.order});`
    ),
  ];

  await fs.mkdir(path.dirname(SQL_FILE), { recursive: true });
  await fs.writeFile(SQL_FILE, stmts.join('\n') + '\n', 'utf-8');

  await execFileAsync(
    'npx',
    ['wrangler', 'd1', 'execute', 'sacchi-baat-db', '--remote', '--file', SQL_FILE],
    { cwd: SITE_DIR }
  );
  console.log('[D1] Created ad_slots table and seeded 9 active Bikaner sponsor banners.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
