import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { jsonResponse } from '../../../lib/newsroomAuth';
import { getBetterAuth } from '../../../lib/betterAuth';

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const token = String(body.token || '').trim();
    const password = String(body.password || '');

    if (!email || !token) {
      return jsonResponse({ error: 'अमान्य या अधूरा रीसेट लिंक।' }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ error: 'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।' }, 400);
    }

    const e = env as any;
    const identifier = `reset:${email}`;
    const tokenHash = await sha256Hex(token);

    const record = await e.DB.prepare(
      `SELECT id, value, expiresAt FROM ba_verification WHERE identifier = ? AND value = ? LIMIT 1`
    )
      .bind(identifier, tokenHash)
      .first();

    if (!record) {
      return jsonResponse({ error: 'रीसेट लिंक अमान्य है या पहले ही उपयोग किया जा चुका है।' }, 400);
    }

    if (new Date(String(record.expiresAt)).getTime() < Date.now()) {
      await e.DB.prepare(`DELETE FROM ba_verification WHERE id = ?`).bind(String(record.id)).run();
      return jsonResponse({ error: 'रीसेट लिंक की समय-सीमा समाप्त हो चुकी है। कृपया नया लिंक मांगें।' }, 400);
    }

    const user = await e.DB.prepare(`SELECT id FROM ba_user WHERE lower(email) = ? LIMIT 1`)
      .bind(email)
      .first();
    if (!user) {
      return jsonResponse({ error: 'उपयोगकर्ता नहीं मिला।' }, 404);
    }

    const auth = getBetterAuth(new URL(request.url).origin);
    const ctx = await auth.$context;
    const hashed = await ctx.password.hash(password);
    const nowIso = new Date().toISOString();

    const acct = await e.DB.prepare(
      `SELECT id FROM ba_account WHERE userId = ? AND providerId = 'credential' LIMIT 1`
    )
      .bind(String(user.id))
      .first();

    if (acct) {
      await e.DB.prepare(`UPDATE ba_account SET password = ?, updatedAt = ? WHERE id = ?`)
        .bind(hashed, nowIso, String(acct.id))
        .run();
    } else {
      const acctId = `acct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await e.DB.prepare(
        `INSERT INTO ba_account (id, accountId, providerId, userId, password, createdAt, updatedAt)
         VALUES (?, ?, 'credential', ?, ?, ?, ?)`
      )
        .bind(acctId, String(user.id), String(user.id), hashed, nowIso, nowIso)
        .run();
    }

    await e.DB.prepare(`DELETE FROM ba_verification WHERE identifier = ?`).bind(identifier).run();
    await e.DB.prepare(`DELETE FROM ba_session WHERE userId = ?`).bind(String(user.id)).run();

    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse({ error: 'पासवर्ड बदलने में त्रुटि हुई।' }, 500);
  }
};
