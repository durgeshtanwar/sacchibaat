import type { APIRoute } from 'astro';
import { getBetterAuth } from '../../../lib/betterAuth';

export const ALL: APIRoute = async (context) => {
  const origin = new URL(context.request.url).origin;
  const auth = getBetterAuth(origin);
  return auth.handler(context.request);
};
