import { betterAuth } from 'better-auth';
import { Kysely } from 'kysely';
import { D1Dialect } from 'kysely-d1';
import { env } from 'cloudflare:workers';

export function getBetterAuth(baseURL?: string) {
  const e = env as any;
  const db = new Kysely({
    dialect: new D1Dialect({ database: e.DB }),
  });

  const hasGoogle = Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);

  return betterAuth({
    database: {
      db,
      type: 'sqlite',
    },
    secret: e.BETTER_AUTH_SECRET || 'dev-better-auth-secret-change-in-prod',
    baseURL: baseURL || e.BETTER_AUTH_URL || 'https://sacchi-baat-site.durgeshprojects.workers.dev',
    trustedOrigins: [
      'https://sacchi-baat-site.durgeshprojects.workers.dev',
      'https://sacchibaat.in',
      'https://www.sacchibaat.in',
      'http://localhost:4321',
      'http://localhost:4322',
    ],
    user: { modelName: 'ba_user' },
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
