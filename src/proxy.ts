import { NextRequest, NextResponse } from 'next/server';
import { hasOwnerSession, unauthorized } from '@/lib/owner';

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (
    pathname === '/api/auth' ||
    pathname.startsWith('/api/auth/') ||
    // The sandboxed slide viewer loads these static assets without cookies.
    pathname === '/mnemo-slide-viewer.html' ||
    pathname === '/mnemo-slide-viewer.js' ||
    pathname === '/pdf.worker.min.mjs'
  ) {
    return NextResponse.next();
  }

  const signedIn = await hasOwnerSession(request);
  if (pathname === '/sign-in') {
    return signedIn
      ? NextResponse.redirect(new URL('/', request.url))
      : NextResponse.next();
  }
  if (signedIn) return NextResponse.next();
  if (pathname === '/api' || pathname.startsWith('/api/'))
    return unauthorized();

  const signIn = new URL('/sign-in', request.url);
  if (pathname !== '/' || search)
    signIn.searchParams.set('callbackUrl', pathname + search);
  return NextResponse.redirect(signIn, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export const config = {
  matcher: [
    '/((?!_next/static/|_next/image|favicon.ico|icon.svg|apple-icon.png).*)',
  ],
};
