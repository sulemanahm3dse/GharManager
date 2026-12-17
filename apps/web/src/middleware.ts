import { NextResponse, type NextRequest } from 'next/server';

/**
 * Cheap UX redirect when no access cookie. Security remains on the API.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApp =
    pathname.startsWith('/onboarding') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/h/');
  if (!isApp) return NextResponse.next();

  const hasAccess = request.cookies.has('gm_at') || request.cookies.has('gm_rt');
  if (!hasAccess) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('returnTo', pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/onboarding/:path*', '/profile/:path*', '/h/:path*'],
};
