import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { requireNewsroomRole, jsonResponse } from '../../../lib/newsroomAuth';
import { getBetterAuth } from '../../../lib/betterAuth';
import {
  ensureRolesAndAuthorsSchema,
  getAllBylines,
  normalizeRole,
  upsertBylineAndProfile,
} from '../../../lib/authors';

export const GET: APIRoute = async ({ request }) => {
  const { auth, errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse || !auth) return errorResponse!;

  const e = env as any;
  await ensureRolesAndAuthorsSchema(e.DB);

  const usersRes = await e.DB.prepare(
    `SELECT u.id, u.name, u.email, COALESCE(u.role, 'admin') AS role, u.byline_id,
            b.display_name AS byline_name, u.createdAt
     FROM ba_user u
     LEFT JOIN _emdash_bylines b ON b.id = u.byline_id
     ORDER BY u.createdAt ASC`
  ).all();

  const bylines = await getAllBylines(e.DB);
  return jsonResponse({
    ok: true,
    users: usersRes?.results || [],
    bylines,
    currentUserId: auth.id,
  });
};

export const POST: APIRoute = async ({ request }) => {
  const { auth, errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse || !auth) return errorResponse!;

  const e = env as any;
  await ensureRolesAndAuthorsSchema(e.DB);
  const body = await request.json();

  if (body.action === 'upsert_byline') {
    const displayName = String(body.display_name || '').trim();
    if (!displayName) return jsonResponse({ error: 'लेखक का नाम आवश्यक है।' }, 400);
    const byline = await upsertBylineAndProfile(e.DB, {
      id: body.id ? String(body.id) : undefined,
      display_name: displayName,
      slug: body.slug ? String(body.slug) : undefined,
      designation: body.designation ? String(body.designation) : '',
      bio: body.bio ? String(body.bio) : '',
      avatar_url: body.avatar_url ? String(body.avatar_url) : '',
      social_url: body.social_url ? String(body.social_url) : '',
    });
    return jsonResponse({ ok: true, byline });
  }

  // Create team member via Better Auth so ba_account password hashing matches login
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const role = normalizeRole(body.role || 'author');

  if (!name || !email || password.length < 8) {
    return jsonResponse({ error: 'नाम, ईमेल और कम से कम 8 अक्षरों का पासवर्ड आवश्यक है।' }, 400);
  }

  const existing = await e.DB.prepare(`SELECT id FROM ba_user WHERE lower(email) = ? LIMIT 1`).bind(email).first();
  if (existing) {
    return jsonResponse({ error: 'यह ईमेल पहले से पंजीकृत है।' }, 400);
  }

  const betterAuth = getBetterAuth(new URL(request.url).origin);
  let createdUserId = '';
  try {
    const res = await betterAuth.api.signUpEmail({
      body: { name, email, password },
    });
    createdUserId = String((res as any)?.user?.id || '');
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'उपयोगकर्ता बनाने में त्रुटि।' }, 400);
  }

  if (!createdUserId) {
    const row = await e.DB.prepare(`SELECT id FROM ba_user WHERE lower(email) = ? LIMIT 1`).bind(email).first();
    createdUserId = String(row?.id || '');
  }
  if (!createdUserId) {
    return jsonResponse({ error: 'उपयोगकर्ता ID प्राप्त नहीं हुई।' }, 500);
  }

  let bylineId = String(body.byline_id || '').trim() || null;
  if (!bylineId && body.create_byline !== false) {
    const byline = await upsertBylineAndProfile(e.DB, {
      display_name: name,
      designation: String(body.designation || '').trim(),
    });
    bylineId = byline.id;
  }

  await e.DB.prepare(`UPDATE ba_user SET role = ?, byline_id = ? WHERE id = ?`)
    .bind(role, bylineId, createdUserId)
    .run();

  return jsonResponse({ ok: true, id: createdUserId, role, byline_id: bylineId });
};

export const PATCH: APIRoute = async ({ request }) => {
  const { auth, errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse || !auth) return errorResponse!;

  const e = env as any;
  await ensureRolesAndAuthorsSchema(e.DB);
  const body = await request.json();
  const id = String(body.id || '').trim();
  if (!id) return jsonResponse({ error: 'Missing user id' }, 400);

  if (body.action === 'reset_password') {
    const newPassword = String(body.password || '');
    if (newPassword.length < 8) {
      return jsonResponse({ error: 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' }, 400);
    }
    const betterAuth = getBetterAuth(new URL(request.url).origin);
    const ctx = await betterAuth.$context;
    const hashed = await ctx.password.hash(newPassword);
    await e.DB.prepare(
      `UPDATE ba_account SET password = ?, updatedAt = ? WHERE userId = ? AND providerId = 'credential'`
    )
      .bind(hashed, new Date().toISOString(), id)
      .run();
    return jsonResponse({ ok: true });
  }

  // Update role / byline_id / name
  const target = await e.DB.prepare(`SELECT id, COALESCE(role, 'admin') AS role FROM ba_user WHERE id = ? LIMIT 1`)
    .bind(id)
    .first();
  if (!target) return jsonResponse({ error: 'User not found' }, 404);

  const nextRole = normalizeRole(body.role || target.role);
  if (String(target.role) === 'admin' && nextRole !== 'admin') {
    const adminCountRow = await e.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM ba_user WHERE COALESCE(role, 'admin') = 'admin'`
    ).first();
    if (Number(adminCountRow?.cnt ?? 0) <= 1) {
      return jsonResponse({ error: 'अंतिम Admin की भूमिका नहीं बदली जा सकती।' }, 400);
    }
  }

  const nextBylineId = body.byline_id !== undefined ? String(body.byline_id || '').trim() || null : undefined;
  const nextName = body.name !== undefined ? String(body.name || '').trim() : undefined;

  if (nextBylineId !== undefined && nextName) {
    await e.DB.prepare(`UPDATE ba_user SET role = ?, byline_id = ?, name = ? WHERE id = ?`)
      .bind(nextRole, nextBylineId, nextName, id)
      .run();
  } else if (nextBylineId !== undefined) {
    await e.DB.prepare(`UPDATE ba_user SET role = ?, byline_id = ? WHERE id = ?`)
      .bind(nextRole, nextBylineId, id)
      .run();
  } else {
    await e.DB.prepare(`UPDATE ba_user SET role = ? WHERE id = ?`).bind(nextRole, id).run();
  }

  return jsonResponse({ ok: true, role: nextRole });
};

export const DELETE: APIRoute = async ({ request }) => {
  const { auth, errorResponse } = await requireNewsroomRole(request, ['admin']);
  if (errorResponse || !auth) return errorResponse!;

  const e = env as any;
  await ensureRolesAndAuthorsSchema(e.DB);
  const body = await request.json();
  const id = String(body.id || '').trim();
  if (!id) return jsonResponse({ error: 'Missing id' }, 400);

  if (body.action === 'delete_byline') {
    await e.DB.prepare(`UPDATE ba_user SET byline_id = NULL WHERE byline_id = ?`).bind(id).run();
    await e.DB.prepare(`UPDATE ec_posts SET primary_byline_id = NULL WHERE primary_byline_id = ?`).bind(id).run();
    await e.DB.prepare(`DELETE FROM newsroom_author_profiles WHERE byline_id = ?`).bind(id).run();
    await e.DB.prepare(`DELETE FROM _emdash_bylines WHERE id = ?`).bind(id).run();
    return jsonResponse({ ok: true });
  }

  if (id === auth.id) {
    return jsonResponse({ error: 'आप अपना स्वयं का खाता नहीं हटा सकते।' }, 400);
  }

  const target = await e.DB.prepare(`SELECT id, COALESCE(role, 'admin') AS role FROM ba_user WHERE id = ? LIMIT 1`)
    .bind(id)
    .first();
  if (!target) return jsonResponse({ error: 'User not found' }, 404);

  if (String(target.role) === 'admin') {
    const adminCountRow = await e.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM ba_user WHERE COALESCE(role, 'admin') = 'admin'`
    ).first();
    if (Number(adminCountRow?.cnt ?? 0) <= 1) {
      return jsonResponse({ error: 'अंतिम Admin को हटाया नहीं जा सकता।' }, 400);
    }
  }

  await e.DB.prepare(`DELETE FROM ba_session WHERE userId = ?`).bind(id).run();
  await e.DB.prepare(`DELETE FROM ba_account WHERE userId = ?`).bind(id).run();
  await e.DB.prepare(`DELETE FROM ba_user WHERE id = ?`).bind(id).run();

  return jsonResponse({ ok: true });
};
