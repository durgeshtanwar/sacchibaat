import { env } from 'cloudflare:workers';

export const GOOGLE_KIT_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export const GOOGLE_KIT_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/webmasters.readonly',
  'https://www.googleapis.com/auth/analytics.readonly',
  'https://www.googleapis.com/auth/adsense.readonly',
  'https://www.googleapis.com/auth/siteverification',
];

export interface GoogleKitPublicConfig {
  gsc_verification_code: string;
  ga4_measurement_id: string;
  adsense_publisher_id: string;
  adsense_auto_ads: number;
  ads_txt_content: string;
}

export interface GoogleKitSafeConfig extends GoogleKitPublicConfig {
  gsc_site_url: string;
  ga4_property_id: string;
  connected_email: string;
  oauth_connected: boolean;
  oauth_configured: boolean;
  updated_at: string;
}

interface GoogleKitInternalRow extends GoogleKitPublicConfig {
  gsc_site_url: string;
  ga4_property_id: string;
  connected_email: string;
  access_token: string;
  refresh_token: string;
  token_expires_at: number;
  updated_at: string;
}

function getDb(): any {
  const e = env as any;
  return e?.DB || null;
}

export function isGoogleOAuthConfigured(): boolean {
  const e = env as any;
  return Boolean(e?.GOOGLE_CLIENT_ID && e?.GOOGLE_CLIENT_SECRET);
}

export async function ensureGoogleKitTables(dbArg?: any): Promise<void> {
  const db = dbArg || getDb();
  if (!db) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS google_kit_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        gsc_verification_code TEXT NOT NULL DEFAULT '',
        gsc_site_url TEXT NOT NULL DEFAULT '',
        ga4_measurement_id TEXT NOT NULL DEFAULT '',
        ga4_property_id TEXT NOT NULL DEFAULT '',
        adsense_publisher_id TEXT NOT NULL DEFAULT '',
        adsense_auto_ads INTEGER NOT NULL DEFAULT 0,
        ads_txt_content TEXT NOT NULL DEFAULT '',
        connected_email TEXT NOT NULL DEFAULT '',
        access_token TEXT NOT NULL DEFAULT '',
        refresh_token TEXT NOT NULL DEFAULT '',
        token_expires_at INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS google_kit_cache (
        cache_key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        fetched_at INTEGER NOT NULL
      )`
    )
    .run();
}

/**
 * Safe public reader for `<head>` and `/ads.txt`.
 * Wrapped in try/catch returning `null` so synced portals never break
 * if deployed before migrations run.
 */
export async function getPublicGoogleKitConfig(): Promise<GoogleKitPublicConfig | null> {
  const db = getDb();
  if (!db) return null;
  try {
    const row = await db
      .prepare(
        `SELECT gsc_verification_code, ga4_measurement_id, adsense_publisher_id, adsense_auto_ads, ads_txt_content
         FROM google_kit_config WHERE id = 1 LIMIT 1`
      )
      .first();
    if (!row) return null;
    return {
      gsc_verification_code: String(row.gsc_verification_code || ''),
      ga4_measurement_id: String(row.ga4_measurement_id || ''),
      adsense_publisher_id: String(row.adsense_publisher_id || ''),
      adsense_auto_ads: Number(row.adsense_auto_ads ?? 0),
      ads_txt_content: String(row.ads_txt_content || ''),
    };
  } catch {
    return null;
  }
}

export async function getSafeGoogleKitConfig(): Promise<GoogleKitSafeConfig> {
  const db = getDb();
  const empty: GoogleKitSafeConfig = {
    gsc_verification_code: '',
    gsc_site_url: '',
    ga4_measurement_id: '',
    ga4_property_id: '',
    adsense_publisher_id: '',
    adsense_auto_ads: 0,
    ads_txt_content: '',
    connected_email: '',
    oauth_connected: false,
    oauth_configured: isGoogleOAuthConfigured(),
    updated_at: '',
  };
  if (!db) return empty;
  try {
    await ensureGoogleKitTables(db);
    const row = await db
      .prepare(
        `SELECT gsc_verification_code, gsc_site_url, ga4_measurement_id, ga4_property_id,
                adsense_publisher_id, adsense_auto_ads, ads_txt_content,
                connected_email, refresh_token, access_token, updated_at
         FROM google_kit_config WHERE id = 1 LIMIT 1`
      )
      .first();
    if (!row) return empty;
    return {
      gsc_verification_code: String(row.gsc_verification_code || ''),
      gsc_site_url: String(row.gsc_site_url || ''),
      ga4_measurement_id: String(row.ga4_measurement_id || ''),
      ga4_property_id: String(row.ga4_property_id || ''),
      adsense_publisher_id: String(row.adsense_publisher_id || ''),
      adsense_auto_ads: Number(row.adsense_auto_ads ?? 0),
      ads_txt_content: String(row.ads_txt_content || ''),
      connected_email: String(row.connected_email || ''),
      oauth_connected: Boolean(row.refresh_token || row.access_token),
      oauth_configured: isGoogleOAuthConfigured(),
      updated_at: String(row.updated_at || ''),
    };
  } catch {
    return empty;
  }
}

export function normalizeVerificationCode(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  return match ? match[1].trim() : trimmed;
}

export function normalizeAdSenseClientId(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('ca-pub-')) return trimmed;
  if (trimmed.startsWith('pub-')) return `ca-${trimmed}`;
  if (/^\d{10,20}$/.test(trimmed)) return `ca-pub-${trimmed}`;
  return trimmed;
}

export function toAdsTxtPublisherId(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('ca-pub-')) return trimmed.slice(3);
  if (trimmed.startsWith('pub-')) return trimmed;
  if (/^\d{10,20}$/.test(trimmed)) return `pub-${trimmed}`;
  return trimmed;
}

export function resolveAdsTxtContent(config: GoogleKitPublicConfig | null): string {
  if (!config) return '';
  const manual = String(config.ads_txt_content || '').trim();
  if (manual) return manual + '\n';
  const pubId = toAdsTxtPublisherId(config.adsense_publisher_id);
  if (pubId) {
    return `google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`;
  }
  return '';
}

export async function saveGoogleKitSettings(input: {
  gsc_verification_code?: string;
  gsc_site_url?: string;
  ga4_measurement_id?: string;
  ga4_property_id?: string;
  adsense_publisher_id?: string;
  adsense_auto_ads?: boolean | number;
  ads_txt_content?: string;
}): Promise<void> {
  const db = getDb();
  if (!db) throw new Error('D1 database binding missing');
  await ensureGoogleKitTables(db);
  const now = new Date().toISOString();
  const gscCode = normalizeVerificationCode(input.gsc_verification_code || '');
  const gscUrl = String(input.gsc_site_url || '').trim();
  const ga4Meas = String(input.ga4_measurement_id || '').trim();
  const ga4Prop = String(input.ga4_property_id || '').trim().replace(/^properties\//, '');
  const pubId = normalizeAdSenseClientId(input.adsense_publisher_id || '');
  const autoAds = input.adsense_auto_ads ? 1 : 0;
  const adsTxt = String(input.ads_txt_content || '').trim();

  await db
    .prepare(
      `INSERT INTO google_kit_config (
         id, gsc_verification_code, gsc_site_url, ga4_measurement_id, ga4_property_id,
         adsense_publisher_id, adsense_auto_ads, ads_txt_content, updated_at
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         gsc_verification_code = excluded.gsc_verification_code,
         gsc_site_url = excluded.gsc_site_url,
         ga4_measurement_id = excluded.ga4_measurement_id,
         ga4_property_id = excluded.ga4_property_id,
         adsense_publisher_id = excluded.adsense_publisher_id,
         adsense_auto_ads = excluded.adsense_auto_ads,
         ads_txt_content = excluded.ads_txt_content,
         updated_at = excluded.updated_at`
    )
    .bind(gscCode, gscUrl, ga4Meas, ga4Prop, pubId, autoAds, adsTxt, now)
    .run();

  // Invalidate analytics cache when properties change
  await db.prepare(`DELETE FROM google_kit_cache`).run();
}

export async function saveGoogleOAuthTokens(input: {
  connected_email: string;
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}): Promise<void> {
  const db = getDb();
  if (!db) throw new Error('D1 database binding missing');
  await ensureGoogleKitTables(db);
  const nowIso = new Date().toISOString();
  const expiresAt = Date.now() + Math.max(60, Number(input.expires_in || 3600)) * 1000;

  const existing = await db
    .prepare(`SELECT refresh_token FROM google_kit_config WHERE id = 1 LIMIT 1`)
    .first();
  const finalRefresh = input.refresh_token || String(existing?.refresh_token || '');

  await db
    .prepare(
      `INSERT INTO google_kit_config (
         id, connected_email, access_token, refresh_token, token_expires_at, updated_at
       ) VALUES (1, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         connected_email = excluded.connected_email,
         access_token = excluded.access_token,
         refresh_token = CASE WHEN excluded.refresh_token != '' THEN excluded.refresh_token ELSE google_kit_config.refresh_token END,
         token_expires_at = excluded.token_expires_at,
         updated_at = excluded.updated_at`
    )
    .bind(input.connected_email, input.access_token, finalRefresh, expiresAt, nowIso)
    .run();

  await db.prepare(`DELETE FROM google_kit_cache`).run();
}

export async function disconnectGoogleOAuth(): Promise<void> {
  const db = getDb();
  if (!db) return;
  await ensureGoogleKitTables(db);
  await db
    .prepare(
      `UPDATE google_kit_config
       SET connected_email = '', access_token = '', refresh_token = '', token_expires_at = 0, updated_at = ?
       WHERE id = 1`
    )
    .bind(new Date().toISOString())
    .run();
  await db.prepare(`DELETE FROM google_kit_cache`).run();
}

async function getInternalConfig(): Promise<GoogleKitInternalRow | null> {
  const db = getDb();
  if (!db) return null;
  await ensureGoogleKitTables(db);
  const row = await db.prepare(`SELECT * FROM google_kit_config WHERE id = 1 LIMIT 1`).first();
  if (!row) return null;
  return {
    gsc_verification_code: String(row.gsc_verification_code || ''),
    gsc_site_url: String(row.gsc_site_url || ''),
    ga4_measurement_id: String(row.ga4_measurement_id || ''),
    ga4_property_id: String(row.ga4_property_id || ''),
    adsense_publisher_id: String(row.adsense_publisher_id || ''),
    adsense_auto_ads: Number(row.adsense_auto_ads ?? 0),
    ads_txt_content: String(row.ads_txt_content || ''),
    connected_email: String(row.connected_email || ''),
    access_token: String(row.access_token || ''),
    refresh_token: String(row.refresh_token || ''),
    token_expires_at: Number(row.token_expires_at || 0),
    updated_at: String(row.updated_at || ''),
  };
}

export async function getValidAccessToken(): Promise<{
  token: string | null;
  error?: string;
  config: GoogleKitInternalRow | null;
}> {
  const config = await getInternalConfig();
  if (!config || (!config.access_token && !config.refresh_token)) {
    return { token: null, error: 'not_connected', config };
  }

  if (config.access_token && config.token_expires_at > Date.now() + 60_000) {
    return { token: config.access_token, config };
  }

  if (!config.refresh_token) {
    return { token: null, error: 'missing_refresh_token', config };
  }

  const e = env as any;
  if (!e?.GOOGLE_CLIENT_ID || !e?.GOOGLE_CLIENT_SECRET) {
    return { token: null, error: 'oauth_not_configured', config };
  }

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: String(e.GOOGLE_CLIENT_ID),
        client_secret: String(e.GOOGLE_CLIENT_SECRET),
        refresh_token: config.refresh_token,
        grant_type: 'refresh_token',
      }),
    });
    const data = (await res.json()) as any;
    if (!res.ok || !data?.access_token) {
      if (data?.error === 'invalid_grant') {
        await disconnectGoogleOAuth();
        return { token: null, error: 'invalid_grant', config: null };
      }
      return { token: null, error: String(data?.error || 'refresh_failed'), config };
    }

    const db = getDb();
    const expiresAt = Date.now() + Math.max(60, Number(data.expires_in || 3600)) * 1000;
    await db
      .prepare(`UPDATE google_kit_config SET access_token = ?, token_expires_at = ?, updated_at = ? WHERE id = 1`)
      .bind(String(data.access_token), expiresAt, new Date().toISOString())
      .run();

    return { token: String(data.access_token), config };
  } catch (err: any) {
    return { token: null, error: err?.message || 'token_refresh_error', config };
  }
}

export async function listGoogleProperties(accessToken: string) {
  const headers = { Authorization: `Bearer ${accessToken}` };

  const [gscSites, rawGa4Properties, adsenseAccounts] = await Promise.all([
    fetch('https://www.googleapis.com/webmasters/v3/sites', { headers })
      .then(async (r) => (r.ok ? ((await r.json()) as any)?.siteEntry || [] : []))
      .catch(() => []),
    fetch('https://analyticsadmin.googleapis.com/v1beta/accountSummaries', { headers })
      .then(async (r) => {
        if (!r.ok) return [];
        const json = (await r.json()) as any;
        const props: Array<{ propertyId: string; displayName: string }> = [];
        for (const acc of json?.accountSummaries || []) {
          for (const p of acc?.propertySummaries || []) {
            const id = String(p.property || '').replace(/^properties\//, '');
            if (id) props.push({ propertyId: id, displayName: `${p.displayName || id} (${id})` });
          }
        }
        return props;
      })
      .catch(() => []),
    fetch('https://adsense.googleapis.com/v2/accounts', { headers })
      .then(async (r) => (r.ok ? ((await r.json()) as any)?.accounts || [] : []))
      .catch(() => []),
  ]);

  // Fetch GA4 web data streams (up to 10 properties) to auto-discover G-XXXX Measurement IDs
  const ga4Properties = await Promise.all(
    rawGa4Properties.slice(0, 10).map(async (p) => {
      try {
        const res = await fetch(
          `https://analyticsadmin.googleapis.com/v1beta/properties/${encodeURIComponent(p.propertyId)}/dataStreams`,
          { headers }
        );
        if (!res.ok) return { ...p, measurementId: '', defaultUri: '' };
        const json = (await res.json()) as any;
        const webStream = ((json?.dataStreams || []) as any[]).find(
          (s) => s.type === 'WEB_DATA_STREAM' && s.webStreamData?.measurementId
        );
        return {
          ...p,
          measurementId: String(webStream?.webStreamData?.measurementId || ''),
          defaultUri: String(webStream?.webStreamData?.defaultUri || ''),
        };
      } catch {
        return { ...p, measurementId: '', defaultUri: '' };
      }
    })
  );

  return {
    gscSites: (gscSites as any[]).map((s) => ({
      siteUrl: String(s.siteUrl || ''),
      permissionLevel: String(s.permissionLevel || ''),
    })),
    ga4Properties,
    adsenseAccounts: (adsenseAccounts as any[]).map((a) => ({
      name: String(a.name || ''),
      displayName: String(a.displayName || a.name || ''),
      publisherId: String(a.name || '').replace(/^accounts\//, ''),
    })),
  };
}

function normalizeHost(urlOrHost: string): string {
  try {
    const u = urlOrHost.includes('://') ? new URL(urlOrHost) : new URL(`https://${urlOrHost}`);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return urlOrHost.replace(/^sc-domain:/i, '').replace(/^www\./i, '').toLowerCase();
  }
}

export async function autoConfigureGoogleKitFromOAuth(accessToken: string, siteOrigin: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  const existing = await getInternalConfig();
  const targetHost = normalizeHost(siteOrigin);

  const props = await listGoogleProperties(accessToken);

  let gscSiteUrl = existing?.gsc_site_url || '';
  if (!gscSiteUrl && props.gscSites.length > 0) {
    const matched =
      props.gscSites.find((s) => normalizeHost(s.siteUrl) === targetHost) ||
      (props.gscSites.length === 1 ? props.gscSites[0] : null);
    if (matched) gscSiteUrl = matched.siteUrl;
  }

  let ga4PropertyId = existing?.ga4_property_id || '';
  let ga4MeasurementId = existing?.ga4_measurement_id || '';
  if ((!ga4PropertyId || !ga4MeasurementId) && props.ga4Properties.length > 0) {
    const matchedGa4 =
      props.ga4Properties.find((p) => p.defaultUri && normalizeHost(p.defaultUri) === targetHost) ||
      (props.ga4Properties.length === 1 ? props.ga4Properties[0] : null);
    if (matchedGa4) {
      if (!ga4PropertyId) ga4PropertyId = matchedGa4.propertyId;
      if (!ga4MeasurementId && matchedGa4.measurementId) ga4MeasurementId = matchedGa4.measurementId;
    }
  }

  let adsensePublisherId = existing?.adsense_publisher_id || '';
  if (!adsensePublisherId && props.adsenseAccounts.length > 0) {
    adsensePublisherId = normalizeAdSenseClientId(props.adsenseAccounts[0].publisherId);
  }

  let gscVerificationCode = existing?.gsc_verification_code || '';
  if (!gscVerificationCode) {
    try {
      const siteId = siteOrigin.endsWith('/') ? siteOrigin : `${siteOrigin}/`;
      const verRes = await fetch('https://www.googleapis.com/siteVerification/v1/token', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          verificationMethod: 'META',
          site: { type: 'SITE', identifier: siteId },
        }),
      });
      if (verRes.ok) {
        const verJson = (await verRes.json()) as any;
        if (verJson?.token) {
          gscVerificationCode = normalizeVerificationCode(String(verJson.token));
        }
      }
    } catch {
      // Site Verification API optional
    }
  }

  await saveGoogleKitSettings({
    gsc_verification_code: gscVerificationCode,
    gsc_site_url: gscSiteUrl,
    ga4_measurement_id: ga4MeasurementId,
    ga4_property_id: ga4PropertyId,
    adsense_publisher_id: adsensePublisherId,
    adsense_auto_ads: existing?.adsense_auto_ads ?? 0,
    ads_txt_content: existing?.ads_txt_content || '',
  });
}

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  return d.toISOString().slice(0, 10);
}

export async function fetchGoogleKitReport(days: 7 | 28 = 28, forceRefresh = false) {
  const db = getDb();
  if (!db) return { ok: false, error: 'Database missing' };
  await ensureGoogleKitTables(db);

  const cacheKey = `report_${days}d`;
  if (!forceRefresh) {
    try {
      const cachedRow = await db
        .prepare(`SELECT payload_json, fetched_at FROM google_kit_cache WHERE cache_key = ? LIMIT 1`)
        .bind(cacheKey)
        .first();
      if (cachedRow && Date.now() - Number(cachedRow.fetched_at || 0) < GOOGLE_KIT_CACHE_TTL_MS) {
        const parsed = JSON.parse(String(cachedRow.payload_json));
        return { ...parsed, cached: true, fetchedAt: Number(cachedRow.fetched_at) };
      }
    } catch {
      // ignore corrupt cache
    }
  }

  const { token, error, config } = await getValidAccessToken();
  if (!token || !config) {
    return {
      ok: false,
      error: error === 'invalid_grant' ? 'Google connection expired (invalid_grant). Please reconnect.' : error || 'Not connected',
      needsReconnect: error === 'invalid_grant',
    };
  }

  const startDate = isoDateDaysAgo(days);
  const endDate = isoDateDaysAgo(1);
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const errors: Record<string, string> = {};

  // 1. Search Console
  let gsc: any = null;
  if (config.gsc_site_url) {
    try {
      const base = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(config.gsc_site_url)}/searchAnalytics/query`;
      const [totalsRes, queriesRes, pagesRes] = await Promise.all([
        fetch(base, {
          method: 'POST',
          headers,
          body: JSON.stringify({ startDate, endDate, rowLimit: 1 }),
        }),
        fetch(base, {
          method: 'POST',
          headers,
          body: JSON.stringify({ startDate, endDate, dimensions: ['query'], rowLimit: 10 }),
        }),
        fetch(base, {
          method: 'POST',
          headers,
          body: JSON.stringify({ startDate, endDate, dimensions: ['page'], rowLimit: 10 }),
        }),
      ]);

      const totalsJson = (await totalsRes.json()) as any;
      if (!totalsRes.ok) throw new Error(totalsJson?.error?.message || `HTTP ${totalsRes.status}`);
      const queriesJson = queriesRes.ok ? ((await queriesRes.json()) as any) : { rows: [] };
      const pagesJson = pagesRes.ok ? ((await pagesRes.json()) as any) : { rows: [] };

      const qRows = (queriesJson.rows || []) as any[];
      const pRows = (pagesJson.rows || []) as any[];
      const sumClicks = totalsJson?.rows?.[0]?.clicks ?? qRows.reduce((a, r) => a + Number(r.clicks || 0), 0);
      const sumImpr = totalsJson?.rows?.[0]?.impressions ?? qRows.reduce((a, r) => a + Number(r.impressions || 0), 0);
      const avgCtr = sumImpr > 0 ? (sumClicks / sumImpr) * 100 : 0;
      const avgPos = totalsJson?.rows?.[0]?.position ?? (qRows.length ? qRows[0].position : 0);

      gsc = {
        clicks: Number(sumClicks || 0),
        impressions: Number(sumImpr || 0),
        ctr: Number(avgCtr.toFixed(2)),
        position: Number(Number(avgPos || 0).toFixed(1)),
        topQueries: qRows.map((r) => ({
          query: String(r.keys?.[0] || ''),
          clicks: Number(r.clicks || 0),
          impressions: Number(r.impressions || 0),
          ctr: Number((Number(r.ctr || 0) * 100).toFixed(1)),
          position: Number(Number(r.position || 0).toFixed(1)),
        })),
        topPages: pRows.map((r) => ({
          page: String(r.keys?.[0] || ''),
          clicks: Number(r.clicks || 0),
          impressions: Number(r.impressions || 0),
        })),
      };
    } catch (err: any) {
      errors.gsc = err?.message || 'Failed to fetch Search Console data';
    }
  }

  // 2. GA4 Data API
  let ga4: any = null;
  if (config.ga4_property_id) {
    try {
      const propId = config.ga4_property_id.replace(/^properties\//, '');
      const gaUrl = `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propId)}:runReport`;
      const [summaryRes, topPagesRes] = await Promise.all([
        fetch(gaUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'today' }],
            metrics: [
              { name: 'activeUsers' },
              { name: 'screenPageViews' },
              { name: 'sessions' },
            ],
          }),
        }),
        fetch(gaUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'today' }],
            dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
            metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }],
            limit: 10,
          }),
        }),
      ]);

      const summaryJson = (await summaryRes.json()) as any;
      if (!summaryRes.ok) throw new Error(summaryJson?.error?.message || `HTTP ${summaryRes.status}`);
      const topPagesJson = topPagesRes.ok ? ((await topPagesRes.json()) as any) : { rows: [] };
      const vals = summaryJson?.rows?.[0]?.metricValues || [];
      ga4 = {
        activeUsers: Number(vals[0]?.value || 0),
        pageViews: Number(vals[1]?.value || 0),
        sessions: Number(vals[2]?.value || 0),
        topPages: ((topPagesJson?.rows || []) as any[]).map((r) => ({
          path: String(r.dimensionValues?.[0]?.value || '/'),
          title: String(r.dimensionValues?.[1]?.value || ''),
          views: Number(r.metricValues?.[0]?.value || 0),
          users: Number(r.metricValues?.[1]?.value || 0),
        })),
      };
    } catch (err: any) {
      errors.ga4 = err?.message || 'Failed to fetch GA4 data';
    }
  }

  // 3. AdSense API v2
  let adsense: any = null;
  if (config.adsense_publisher_id) {
    try {
      const pubAccount = `accounts/${toAdsTxtPublisherId(config.adsense_publisher_id)}`;
      const [sYear, sMonth, sDay] = startDate.split('-');
      const [eYear, eMonth, eDay] = endDate.split('-');
      const params = new URLSearchParams({
        dateRange: 'CUSTOM',
        'startDate.year': sYear,
        'startDate.month': String(Number(sMonth)),
        'startDate.day': String(Number(sDay)),
        'endDate.year': eYear,
        'endDate.month': String(Number(eMonth)),
        'endDate.day': String(Number(eDay)),
      });
      params.append('metrics', 'ESTIMATED_EARNINGS');
      params.append('metrics', 'PAGE_VIEWS');
      params.append('metrics', 'CLICKS');
      params.append('metrics', 'PAGE_VIEWS_RPM');

      const adRes = await fetch(`https://adsense.googleapis.com/v2/${pubAccount}/reports:generate?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const adJson = (await adRes.json()) as any;
      if (!adRes.ok) throw new Error(adJson?.error?.message || `HTTP ${adRes.status}`);
      const cells = adJson?.totals?.cells || [];
      adsense = {
        earnings: String(cells[0]?.value || '0.00'),
        pageViews: Number(cells[1]?.value || 0),
        clicks: Number(cells[2]?.value || 0),
        rpm: String(cells[3]?.value || '0.00'),
        currency: String(adJson?.headers?.[0]?.currencyCode || 'USD'),
      };
    } catch (err: any) {
      errors.adsense = err?.message || 'Failed to fetch AdSense data';
    }
  }

  const fetchedAt = Date.now();
  const payload = { ok: true, days, gsc, ga4, adsense, errors };

  await db
    .prepare(
      `INSERT INTO google_kit_cache (cache_key, payload_json, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, fetched_at = excluded.fetched_at`
    )
    .bind(cacheKey, JSON.stringify(payload), fetchedAt)
    .run();

  return { ...payload, cached: false, fetchedAt };
}
