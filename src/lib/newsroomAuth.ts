import { getBetterAuth } from './betterAuth';

export async function requireNewsroomAuth(request: Request) {
  try {
    const auth = getBetterAuth(new URL(request.url).origin);
    const session = await auth.api.getSession({ headers: request.headers });
    return session?.user?.email ? session.user : null;
  } catch {
    return null;
  }
}

export function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
