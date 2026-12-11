function slugifyAuthor(input: string, maxLen = 60): string {
  return String(input || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

export type NewsroomRole = 'admin' | 'editor' | 'author' | 'contributor';

export interface BylineProfile {
  id: string;
  display_name: string;
  slug: string;
  designation: string;
  bio: string;
  avatar_url: string;
  social_url: string;
}

const VALID_ROLES = new Set<NewsroomRole>(['admin', 'editor', 'author', 'contributor']);

export function normalizeRole(raw: unknown): NewsroomRole {
  const val = String(raw || '').trim().toLowerCase() as NewsroomRole;
  return VALID_ROLES.has(val) ? val : 'admin';
}

export async function ensureRolesAndAuthorsSchema(db: any): Promise<void> {
  if (!db) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS newsroom_author_profiles (
           byline_id TEXT PRIMARY KEY,
           designation TEXT NOT NULL DEFAULT '',
           bio TEXT NOT NULL DEFAULT '',
           avatar_url TEXT NOT NULL DEFAULT '',
           social_url TEXT NOT NULL DEFAULT '',
           updated_at INTEGER NOT NULL DEFAULT (unixepoch())
         )`
      )
      .run();

    const baInfo = await db.prepare(`PRAGMA table_info(ba_user)`).all();
    const baCols = new Set((baInfo?.results || []).map((c: any) => String(c.name)));
    if (!baCols.has('role')) {
      await db.prepare(`ALTER TABLE ba_user ADD COLUMN role TEXT NOT NULL DEFAULT 'admin'`).run();
    }
    if (!baCols.has('byline_id')) {
      await db.prepare(`ALTER TABLE ba_user ADD COLUMN byline_id TEXT`).run();
    }

    const postInfo = await db.prepare(`PRAGMA table_info(ec_posts)`).all();
    const postCols = new Set((postInfo?.results || []).map((c: any) => String(c.name)));
    if (!postCols.has('author_user_id')) {
      await db.prepare(`ALTER TABLE ec_posts ADD COLUMN author_user_id TEXT`).run();
    }
  } catch {
    // Non-fatal if DB is read-only or not yet initialized
  }
}

export async function getAllBylines(db: any): Promise<BylineProfile[]> {
  if (!db) return [];
  try {
    await ensureRolesAndAuthorsSchema(db);
    const res = await db
      .prepare(
        `SELECT b.id, b.display_name, b.slug,
                COALESCE(p.designation, '') AS designation,
                COALESCE(p.bio, '') AS bio,
                COALESCE(p.avatar_url, '') AS avatar_url,
                COALESCE(p.social_url, '') AS social_url
         FROM _emdash_bylines b
         LEFT JOIN newsroom_author_profiles p ON p.byline_id = b.id
         ORDER BY b.display_name ASC`
      )
      .all();
    return (res?.results || []).map((r: any) => ({
      id: String(r.id),
      display_name: String(r.display_name || ''),
      slug: String(r.slug || ''),
      designation: String(r.designation || ''),
      bio: String(r.bio || ''),
      avatar_url: String(r.avatar_url || ''),
      social_url: String(r.social_url || ''),
    }));
  } catch {
    return [];
  }
}

export async function getAuthorProfileBySlug(db: any, slug: string): Promise<BylineProfile | null> {
  if (!db || !slug) return null;
  try {
    await ensureRolesAndAuthorsSchema(db);
    const row = await db
      .prepare(
        `SELECT b.id, b.display_name, b.slug,
                COALESCE(p.designation, '') AS designation,
                COALESCE(p.bio, '') AS bio,
                COALESCE(p.avatar_url, '') AS avatar_url,
                COALESCE(p.social_url, '') AS social_url
         FROM _emdash_bylines b
         LEFT JOIN newsroom_author_profiles p ON p.byline_id = b.id
         WHERE b.slug = ?
         LIMIT 1`
      )
      .bind(slug)
      .first();
    if (!row) return null;
    return {
      id: String(row.id),
      display_name: String(row.display_name || ''),
      slug: String(row.slug || ''),
      designation: String(row.designation || ''),
      bio: String(row.bio || ''),
      avatar_url: String(row.avatar_url || ''),
      social_url: String(row.social_url || ''),
    };
  } catch {
    return null;
  }
}

export async function upsertBylineAndProfile(
  db: any,
  input: {
    id?: string;
    display_name: string;
    slug?: string;
    designation?: string;
    bio?: string;
    avatar_url?: string;
    social_url?: string;
  }
): Promise<BylineProfile> {
  await ensureRolesAndAuthorsSchema(db);
  const displayName = String(input.display_name || '').trim();
  const baseSlug = slugifyAuthor(input.slug?.trim() || displayName, 60) || `author-${Date.now()}`;
  const id = (input.id || '').trim() || `byline-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  // Check if byline exists
  const existing = await db.prepare(`SELECT id FROM _emdash_bylines WHERE id = ? LIMIT 1`).bind(id).first();
  if (existing) {
    await db
      .prepare(`UPDATE _emdash_bylines SET display_name = ?, slug = ?, updated_at = ? WHERE id = ?`)
      .bind(displayName, baseSlug, nowIso, id)
      .run();
  } else {
    // Ensure slug uniqueness
    const slugCollision = await db.prepare(`SELECT id FROM _emdash_bylines WHERE slug = ? LIMIT 1`).bind(baseSlug).first();
    const finalSlug = slugCollision ? `${baseSlug}-${Math.random().toString(36).slice(2, 5)}` : baseSlug;
    await db
      .prepare(`INSERT INTO _emdash_bylines (id, display_name, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(id, displayName, finalSlug, nowIso, nowIso)
      .run();
  }

  const designation = String(input.designation || '').trim();
  const bio = String(input.bio || '').trim();
  const avatarUrl = String(input.avatar_url || '').trim();
  const socialUrl = String(input.social_url || '').trim();

  await db
    .prepare(
      `INSERT INTO newsroom_author_profiles (byline_id, designation, bio, avatar_url, social_url, updated_at)
       VALUES (?, ?, ?, ?, ?, unixepoch())
       ON CONFLICT(byline_id) DO UPDATE SET
         designation = excluded.designation,
         bio = excluded.bio,
         avatar_url = excluded.avatar_url,
         social_url = excluded.social_url,
         updated_at = unixepoch()`
    )
    .bind(id, designation, bio, avatarUrl, socialUrl)
    .run();

  const saved = await db.prepare(`SELECT id, display_name, slug FROM _emdash_bylines WHERE id = ?`).bind(id).first();
  return {
    id,
    display_name: String(saved?.display_name || displayName),
    slug: String(saved?.slug || baseSlug),
    designation,
    bio,
    avatar_url: avatarUrl,
    social_url: socialUrl,
  };
}
