/// <reference types="astro/client" />

declare module 'cloudflare:workers' {
  export const env: Record<string, any>;
}

declare namespace astroHTML.JSX {
  interface HTMLAttributes {
    amp?: boolean;
  }
}
