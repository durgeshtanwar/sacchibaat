import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { jsonResponse } from '../../../lib/newsroomAuth';
import { getNewsroomSettings } from '../../../lib/newsroomSettings';

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomTokenHex(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return jsonResponse({ error: 'कृपया सही ईमेल पता दर्ज करें।' }, 400);
    }

    const e = env as any;
    const user = await e.DB.prepare(`SELECT id, name, email FROM ba_user WHERE lower(email) = ? LIMIT 1`)
      .bind(email)
      .first();

    // Always return generic success to avoid email enumeration
    if (!user) {
      return jsonResponse({
        ok: true,
        sent: true,
        message: 'यदि यह ईमेल पंजीकृत है, तो पासवर्ड रीसेट लिंक भेजा गया है।',
      });
    }

    const rawToken = randomTokenHex(32);
    const tokenHash = await sha256Hex(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
    const verificationId = `reset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const identifier = `reset:${email}`;

    await e.DB.prepare(`DELETE FROM ba_verification WHERE identifier = ?`).bind(identifier).run();
    await e.DB.prepare(
      `INSERT INTO ba_verification (id, identifier, value, expiresAt, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(verificationId, identifier, tokenHash, expiresAt, now.toISOString(), now.toISOString())
      .run();

    const origin = new URL(request.url).origin;
    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(email)}`;
    const settings = await getNewsroomSettings();
    const siteName = settings?.site_name || 'TectraCMS';

    let delivered = false;

    // 1) Try Resend if configured
    if (e.RESEND_API_KEY) {
      try {
        const fromAddr = e.EMAIL_FROM || `${siteName} <onboarding@resend.dev>`;
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${e.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromAddr,
            to: [email],
            subject: `${siteName} — पासवर्ड रीसेट करें (Reset Password)`,
            html: `<p>नमस्ते ${String(user.name || '')},</p><p>${siteName} (TectraCMS) का पासवर्ड रीसेट करने के लिए नीचे दिए गए लिंक पर क्लिक करें (30 मिनट के लिए मान्य):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
            text: `Reset your ${siteName} password (valid 30 mins): ${resetUrl}`,
          }),
        });
        if (r.ok) delivered = true;
      } catch {}
    }

    // 2) Try Cloudflare Email Sending binding if configured
    if (!delivered && e.EMAIL && typeof e.EMAIL.send === 'function') {
      try {
        await e.EMAIL.send({
          to: email,
          from: e.EMAIL_FROM || `noreply@${new URL(request.url).hostname}`,
          subject: `${siteName} — Reset Password`,
          text: `Reset your ${siteName} password (valid 30 mins): ${resetUrl}`,
          html: `<p>Reset your ${siteName} password (valid 30 mins):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        });
        delivered = true;
      } catch {}
    }

    if (!delivered) {
      return jsonResponse({
        ok: true,
        sent: false,
        message:
          'ईमेल सेवा इस साइट पर कॉन्फ़िगर नहीं है। कृपया अपने एडमिन से /newsroom/users से पासवर्ड रीसेट करने के लिए कहें।',
      });
    }

    return jsonResponse({
      ok: true,
      sent: true,
      message: 'पासवर्ड रीसेट लिंक आपके ईमेल पर भेज दिया गया है। कृपया इनबॉक्स/स्पैम जांचें।',
    });
  } catch {
    return jsonResponse({ error: 'अनुरोध प्रोसेस करने में त्रुटि हुई।' }, 500);
  }
};
