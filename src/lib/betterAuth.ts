import { betterAuth } from 'better-auth';
import { Kysely } from 'kysely';
import { D1Dialect } from 'kysely-d1';
import { env } from 'cloudflare:workers';
import { NEWSROOM_CONFIG } from '../../newsroom.config';

function resolveAuthSecret(e: any): string {
  const configured = typeof e?.BETTER_AUTH_SECRET === 'string' ? e.BETTER_AUTH_SECRET.trim() : '';
  if (configured) return configured;
  if (import.meta.env.DEV) {
    const g = globalThis as any;
    if (!g.__tectromDevAuthSecret) {
      g.__tectromDevAuthSecret = crypto.randomUUID();
    }
    return g.__tectromDevAuthSecret;
  }
  throw new Error('Missing BETTER_AUTH_SECRET environment variable in production.');
}

export function getBetterAuth(baseURL?: string) {
  const e = env as any;
  const db = new Kysely({
    dialect: new D1Dialect({ database: e.DB }),
  });

  const hasGoogle = Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);
  const origins = Array.from(
    new Set([
      ...(baseURL ? [baseURL] : []),
      NEWSROOM_CONFIG.siteUrl,
      ...NEWSROOM_CONFIG.trustedOrigins,
    ])
  );

  return betterAuth({
    database: {
      db,
      type: 'sqlite',
    },
    secret: resolveAuthSecret(e),
    baseURL: baseURL || e.BETTER_AUTH_URL || NEWSROOM_CONFIG.siteUrl,
    trustedOrigins: origins,
    user: {
      modelName: 'ba_user',
      additionalFields: {
        role: { type: 'string', defaultValue: 'admin', required: false },
        bylineId: { type: 'string', fieldName: 'byline_id', required: false },
      },
    },
    session: {
      modelName: 'ba_session',
      cookieCache: {
        enabled: true,
        maxAge: 300, // 5 min signed cookie cache — eliminates repeated D1 session lookups
      },
    },
    account: { modelName: 'ba_account' },
    verification: { modelName: 'ba_verification' },
    emailAndPassword: {
      enabled: true,
    },
    ...(hasGoogle
      ? {
          socialProviders: {
            google: {
              clientId: e.GOOGLE_CLIENT_ID,
              clientSecret: e.GOOGLE_CLIENT_SECRET,
            },
          },
        }
      : {}),
  });
}

export function isGoogleAuthConfigured(): boolean {
  const e = env as any;
  return Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);
}
