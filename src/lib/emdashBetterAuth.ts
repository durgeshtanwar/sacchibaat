import { getBetterAuth } from './betterAuth';

export async function authenticate(request: Request, _config: unknown) {
  const origin = new URL(request.url).origin;
  const auth = getBetterAuth(origin);
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session?.user?.email) {
    throw new Error('Not authenticated with Better Auth');
  }

  return {
    email: session.user.email,
    name: session.user.name || session.user.email,
    role: 50,
  };
}
