import { env } from 'cloudflare:workers';

export interface TrafficSummary {
  todayViews: number;
  todayUniques: number;
  views7d: number;
  uniques7d: number;
  views30d: number;
  uniques30d: number;
}

const BOT_UA_REGEX =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|twitterbot|linkedinbot|applebot|semrush|ahrefs|mj12bot|yandex|baidu|duckduckbot|headlesschrome|lighthouse|pagespeed|curl\/|wget\/|python-requests|go-http-client|uptime/i;

export function isBotUserAgent(ua: string): boolean {
  if (!ua || ua.trim().length < 8) return true;
  return BOT_UA_REGEX.test(ua);
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isoDateDaysAgo(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 86400_000).toISOString().slice(0, 10);
}

export async function ensureTrafficSchema(dbArg?: any): Promise<void> {
  const db = dbArg || (env as any)?.DB;
  if (!db) return;

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS traffic_daily (
        date TEXT PRIMARY KEY,
        pageviews INTEGER NOT NULL DEFAULT 0,
        unique_visitors INTEGER NOT NULL DEFAULT 0
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS traffic_daily_uniques (
        date TEXT NOT NULL,
        visitor_hash TEXT NOT NULL,
        PRIMARY KEY (date, visitor_hash)
      )`
    )
    .run();

  const alterStatements = [
    `ALTER TABLE ec_posts ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE newsroom_settings ADD COLUMN show_public_visitor_counter INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE newsroom_settings ADD COLUMN show_article_view_counts INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE newsroom_settings ADD COLUMN public_min_views_threshold INTEGER NOT NULL DEFAULT 10000`,
    `ALTER TABLE newsroom_settings ADD COLUMN historical_views_offset INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE newsroom_settings ADD COLUMN ad_booking_whatsapp TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE newsroom_settings ADD COLUMN article_template TEXT NOT NULL DEFAULT 'classic-right'`,
  ];

  for (const sql of alterStatements) {
    try {
      await db.prepare(sql).run();
    } catch {
      // column already exists
    }
  }
}

export async function recordPageView(params: {
  ip: string;
  userAgent: string;
  path: string;
  postId?: string;
}): Promise<{ recorded: boolean; reason?: string }> {
  const db = (env as any)?.DB;
  if (!db) return { recorded: false, reason: 'no_db' };

  const path = String(params.path || '/').trim();
  if (
    path.startsWith('/newsroom') ||
    path.startsWith('/admin') ||
    path.startsWith('/_emdash') ||
    path.startsWith('/api/') ||
    path.startsWith('/sign-in')
  ) {
    return { recorded: false, reason: 'internal_path' };
  }

  if (isBotUserAgent(params.userAgent)) {
    return { recorded: false, reason: 'bot' };
  }

  const today = isoDateDaysAgo(0);
  const cutoff35d = isoDateDaysAgo(35);
  const visitorHash = await sha256Hex(`${params.ip}|${params.userAgent}|${today}`);

  const runTracking = async () => {
    const insertUnique = await db
      .prepare(`INSERT OR IGNORE INTO traffic_daily_uniques (date, visitor_hash) VALUES (?, ?)`)
      .bind(today, visitorHash)
      .run();

    const isNewUnique = Number(insertUnique?.meta?.changes ?? 0) > 0 ? 1 : 0;

    await db
      .prepare(
        `INSERT INTO traffic_daily (date, pageviews, unique_visitors) VALUES (?, 1, ?)
         ON CONFLICT(date) DO UPDATE SET
           pageviews = traffic_daily.pageviews + 1,
           unique_visitors = traffic_daily.unique_visitors + excluded.unique_visitors`
      )
      .bind(today, isNewUnique)
      .run();

    const postId = String(params.postId || '').trim();
    if (postId) {
      try {
        await db
          .prepare(`UPDATE ec_posts SET view_count = COALESCE(view_count, 0) + 1 WHERE id = ?`)
          .bind(postId)
          .run();
      } catch {
        // view_count column may not exist yet before migration
      }
    }

    // Probabilistically purge hashes older than 35 days (~2% of requests)
    if (Math.random() < 0.02) {
      await db.prepare(`DELETE FROM traffic_daily_uniques WHERE date < ?`).bind(cutoff35d).run();
    }
  };

  try {
    await runTracking();
  } catch {
    return { recorded: false };
  }

  return { recorded: true };
}

export async function getTrafficSummary(): Promise<TrafficSummary> {
  const empty: TrafficSummary = {
    todayViews: 0,
    todayUniques: 0,
    views7d: 0,
    uniques7d: 0,
    views30d: 0,
    uniques30d: 0,
  };
  const db = (env as any)?.DB;
  if (!db) return empty;

  try {
    const today = isoDateDaysAgo(0);
    const start7d = isoDateDaysAgo(6);
    const start30d = isoDateDaysAgo(29);

    const row = await db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN date = ? THEN pageviews ELSE 0 END), 0) AS today_views,
           COALESCE(SUM(CASE WHEN date = ? THEN unique_visitors ELSE 0 END), 0) AS today_uniques,
           COALESCE(SUM(CASE WHEN date >= ? THEN pageviews ELSE 0 END), 0) AS views_7d,
           COALESCE(SUM(CASE WHEN date >= ? THEN unique_visitors ELSE 0 END), 0) AS uniques_7d,
           COALESCE(SUM(CASE WHEN date >= ? THEN pageviews ELSE 0 END), 0) AS views_30d,
           COALESCE(SUM(CASE WHEN date >= ? THEN unique_visitors ELSE 0 END), 0) AS uniques_30d
         FROM traffic_daily
         WHERE date >= ?`
      )
      .bind(today, today, start7d, start7d, start30d, start30d, start30d)
      .first();

    if (!row) return empty;
    return {
      todayViews: Number(row.today_views || 0),
      todayUniques: Number(row.today_uniques || 0),
      views7d: Number(row.views_7d || 0),
      uniques7d: Number(row.uniques_7d || 0),
      views30d: Number(row.views_30d || 0),
      uniques30d: Number(row.uniques_30d || 0),
    };
  } catch {
    return empty;
  }
}

export async function getArticleViewCount(postId: string): Promise<number> {
  const db = (env as any)?.DB;
  if (!db || !postId) return 0;
  try {
    const row = await db.prepare(`SELECT view_count FROM ec_posts WHERE id = ? LIMIT 1`).bind(postId).first();
    return Number(row?.view_count || 0);
  } catch {
    return 0;
  }
}
