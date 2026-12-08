import { defineMiddleware } from 'astro:middleware';
import { getBetterAuth } from './betterAuth';

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, origin, search } = context.url;

  if (pathname.startsWith('/_emdash/admin') || pathname.startsWith('/newsroom')) {
    try {
      const auth = getBetterAuth(origin);
      const session = await auth.api.getSession({ headers: context.request.headers });
      if (!session?.user?.email) {
        return context.redirect(`/sign-in?next=${encodeURIComponent(pathname + search)}`);
      }
    } catch {
      return context.redirect(`/sign-in?next=${encodeURIComponent(pathname + search)}`);
    }
  }

  return next();
});
