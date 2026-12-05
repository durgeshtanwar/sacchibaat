import path from 'node:path';
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import emdash from 'emdash/astro';
import { d1, r2 } from '@emdash-cms/cloudflare';

export default defineConfig({
  site: 'https://sacchibaat.in',
  output: 'server',
  adapter: cloudflare(),
  integrations: [
    {
      name: 'tectrom-pre-auth',
      hooks: {
        'astro:config:setup': ({ addMiddleware }) => {
          addMiddleware({
            entrypoint: path.resolve('./src/lib/preAuthMiddleware.ts'),
            order: 'pre',
          });
        },
      },
    },
    react(),
    emdash({
      database: d1({ binding: 'DB' }),
      storage: r2({ binding: 'MEDIA' }),
      auth: {
        type: 'better-auth',
        entrypoint: path.resolve('./src/lib/emdashBetterAuth.ts'),
        config: {},
      },
    }),
  ],
});
