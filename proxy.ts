import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_CHECK_PATH, ACCESS_MARKER_COOKIE, readAccessMarker } from '@/lib/restrictions/access-marker';
import { CUSTOMER_RESTRICTED_MESSAGE } from '@/lib/restrictions/policy';

/**
 * Full-website restriction gate.
 *
 * The matcher only fires for requests that carry the encrypted access marker cookie, which the
 * server sets after identifying a visitor with an active full-website restriction. Ordinary
 * shoppers never invoke this proxy, so it adds no function runs and keeps static pages cacheable.
 * It never touches the database: a valid marker sends page requests to the authoritative check
 * (which clears the marker when the restriction was lifted or expired) and refuses API calls.
 * Admin, the Access Denied page, the contact (appeal) page, webhooks and static files are exempt.
 */
export async function proxy(request: NextRequest) {
  // The adapter may invoke the proxy without applying its cookie matcher first.
  // Sending a deletion cookie on these requests prevents all shared Pages caching.
  const value = request.cookies.get(ACCESS_MARKER_COOKIE)?.value;
  if (value === undefined) return NextResponse.next();
  const marker = await readAccessMarker(value);
  if (!marker) {
    const response = NextResponse.next();
    response.cookies.delete(ACCESS_MARKER_COOKIE);
    return response;
  }
  const { pathname, search } = request.nextUrl;
  const headers = { 'Cache-Control': 'private, no-store' };
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: CUSTOMER_RESTRICTED_MESSAGE, code: 'ACCESS_RESTRICTED' }, { status: 403, headers });
  }
  const check = new URL(ACCESS_CHECK_PATH, request.url);
  check.searchParams.set('next', `${pathname}${search}`);
  return NextResponse.redirect(check, { status: 307, headers });
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/|api/access/|api/admin/|api/webhooks/|api/contact$|admin|access-denied|contact$|brand/|uploads/|favicon|robots\\.txt|sitemap\\.xml|manifest\\.webmanifest|feeds/|.*\\.[a-zA-Z0-9]{2,5}$).*)',
      has: [{ type: 'cookie', key: 'orlina_access' }],
    },
  ],
};
