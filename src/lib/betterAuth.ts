import { betterAuth } from 'better-auth';
import { Kysely } from 'kysely';
import { D1Dialect } from 'kysely-d1';
import { env } from 'cloudflare:workers';
import { NEWSROOM_CONFIG } from '../../newsroom.config';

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
    secret: e.BETTER_AUTH_SECRET || 'dev-better-auth-secret-change-in-prod',
    baseURL: baseURL || e.BETTER_AUTH_URL || NEWSROOM_CONFIG.siteUrl,
    trustedOrigins: origins,
    user: {
      modelName: 'ba_user',
      additionalFields: {
        role: { type: 'string', defaultValue: 'admin', required: false },
        bylineId: { type: 'string', fieldName: 'byline_id', required: false },
      },
    },
    session: { modelName: 'ba_session' },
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
