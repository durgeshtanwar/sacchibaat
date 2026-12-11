import path from 'node:path';
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import emdash from 'emdash/astro';
import { d1, r2 } from '@emdash-cms/cloudflare';
import { NEWSROOM_CONFIG } from './newsroom.config';

export default defineConfig({
  site: NEWSROOM_CONFIG.siteUrl,
  output: 'server',
  adapter: cloudflare(),
  integrations: [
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
