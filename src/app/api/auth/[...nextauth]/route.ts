import NextAuth from 'next-auth';
import type { NextRequest } from 'next/server';
import { authOptions } from '@/lib/auth';

const auth = NextAuth(authOptions);

async function handler(
  request: NextRequest,
  context: { params: Promise<{ nextauth: string[] }> },
) {
  const { nextauth } = await context.params;
  // NextAuth forwards query parameters as provider options on sign-in.
  // Keep Google's requested scopes and callback fixed.
  if (
    nextauth[0] === 'signin' &&
    request.method === 'POST' &&
    request.nextUrl.search
  ) {
    return new Response(null, { status: 400 });
  }
  return auth(request, context);
}

export { handler as GET, handler as POST };
