import 'server-only';
import { getToken } from 'next-auth/jwt';
import { NextRequest, NextResponse } from 'next/server';

export function isOwnerEmail(email: unknown) {
  const owner = process.env.MNEMO_OWNER_EMAIL?.trim().toLowerCase();
  return !!owner && typeof email === 'string' && email.toLowerCase() === owner;
}

// Only trust the verified Google ID token profile, never the submitted email.
export function allowGoogleOwner({
  account,
  profile,
}: {
  account: { provider: string } | null;
  profile?: { email?: string; email_verified?: unknown };
}) {
  return (
    account?.provider === 'google' &&
    profile?.email_verified === true &&
    isOwnerEmail(profile.email)
  );
}

export async function hasOwnerSession(req: NextRequest) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) return false;
  const token = await getToken({ req, secret });
  return isOwnerEmail(token?.email);
}

export function unauthorized() {
  return NextResponse.json(
    { error: 'Sign in to access this library.' },
    { status: 401, headers: { 'Cache-Control': 'private, no-store' } },
  );
}

// Check again in every handler before reading a deck or invoking a paid service.
export function withOwner<Args extends unknown[]>(
  handler: (req: NextRequest, ...args: Args) => Promise<Response>,
) {
  return async (req: NextRequest, ...args: Args) => {
    if (!(await hasOwnerSession(req))) return unauthorized();
    return handler(req, ...args);
  };
}
