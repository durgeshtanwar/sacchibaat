import { env } from 'cloudflare:workers';
import { getBetterAuth } from './betterAuth';
import { normalizeRole, type NewsroomRole } from './authors';

export interface NewsroomAuthContext {
  user: any;
  email: string;
  id: string;
  role: NewsroomRole;
  bylineId: string | null;
  forbidden?: boolean;
}

// Per-request memoization so middleware, page frontmatter, and NewsroomLayout
// share a single Better Auth + role lookup per HTTP request (0 duplicate D1 queries).
const requestAuthCache = new WeakMap<Request, Promise<NewsroomAuthContext | null>>();

async function resolveBaseAuth(request: Request): Promise<NewsroomAuthContext | null> {
  try {
    const auth = getBetterAuth(new URL(request.url).origin);
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user?.email) return null;

    const user = session.user as any;
    let role: NewsroomRole = normalizeRole(user.role ?? 'admin');
    let bylineId: string | null = user.bylineId ? String(user.bylineId) : null;

    // Only hit D1 for role/byline_id if they aren't already present on the session cookie/user object
    if (user.role === undefined || user.role === null || user.bylineId === undefined) {
      try {
        const db = (env as any).DB;
        if (db && user.id) {
          const row = await db
            .prepare(`SELECT role, byline_id FROM ba_user WHERE id = ? LIMIT 1`)
            .bind(String(user.id))
            .first();
          if (row) {
            if (row.role) role = normalizeRole(row.role);
            if (row.byline_id !== undefined) {
              bylineId = row.byline_id ? String(row.byline_id) : null;
            }
          }
        }
      } catch {
        // Graceful fallback if ba_user.role / byline_id migration hasn't run yet
      }
    }

    return {
      user,
      id: String(user.id || ''),
      email: String(user.email || ''),
      role,
      bylineId,
      forbidden: false,
    };
  } catch {
    return null;
  }
}

export async function requireNewsroomAuth(
  request: Request,
  allowedRoles?: NewsroomRole[]
): Promise<NewsroomAuthContext | null> {
  let promise = requestAuthCache.get(request);
  if (!promise) {
    promise = resolveBaseAuth(request);
    requestAuthCache.set(request, promise);
  }
  const base = await promise;
  if (!base) return null;

  const forbidden = Boolean(allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(base.role));
  return { ...base, forbidden };
}

export async function requireNewsroomRole(
  request: Request,
  allowedRoles: NewsroomRole[]
): Promise<{ auth: NewsroomAuthContext | null; errorResponse: Response | null }> {
  const auth = await requireNewsroomAuth(request, allowedRoles);
  if (!auth) {
    return { auth: null, errorResponse: jsonResponse({ error: 'Unauthorized' }, 401) };
  }
  if (auth.forbidden) {
    return { auth, errorResponse: jsonResponse({ error: 'Forbidden: insufficient role permissions' }, 403) };
  }
  return { auth, errorResponse: null };
}

export function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
