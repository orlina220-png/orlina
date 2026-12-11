import { NextResponse, type NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ACCESS_DENIED_PATH, ACCESS_MARKER_COOKIE, readAccessMarker, safeReturnPath } from '@/lib/restrictions/access-marker';
import { applyAccessMarker, clearAccessMarker, recordBlockedAttempt, type RestrictionMatch } from '@/lib/restrictions/enforcement';
import { activeRestrictionWhere, type RestrictionScope } from '@/lib/restrictions/policy';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };

/**
 * Authoritative full-website check for visitors carrying the access marker (see proxy.ts).
 * Re-reads the restrictions named in the encrypted marker: still active → Access Denied (the
 * marker is renewed); lifted or expired → the marker is cleared and the visitor continues.
 * If the database is unreachable the visitor is shown Access Denied (fail closed) without the
 * marker being touched, so a later request re-checks. If the restriction tables do not exist
 * (the upgrade was rolled back), the marker is cleared.
 */
export async function GET(request: NextRequest) {
  const next = safeReturnPath(request.nextUrl.searchParams.get('next'));
  const marker = await readAccessMarker(request.cookies.get(ACCESS_MARKER_COOKIE)?.value);
  const redirect = (path: string) => {
    // Build from this site's origin and confirm it stayed there, so no path can turn into another host.
    const origin = request.nextUrl.origin;
    let target = new URL(`${origin}${path}`);
    if (target.origin !== origin) target = new URL('/', origin);
    return NextResponse.redirect(target, { status: 303, headers: noStore });
  };

  if (!marker) {
    const response = redirect(next);
    clearAccessMarker(response);
    return response;
  }

  let matches: RestrictionMatch[];
  try {
    const rows = await prisma.customerRestriction.findMany({
      where: { id: { in: marker.restrictionIds }, scope: 'SITE', ...activeRestrictionWhere() },
      select: { id: true, scope: true, expiresAt: true },
    });
    matches = rows.map((row) => ({ id: row.id, scope: row.scope as RestrictionScope, expiresAt: row.expiresAt }));
  } catch (error) {
    // Restriction tables removed (upgrade rolled back): nothing can be restricted any more.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') {
      matches = [];
    } else {
      console.error('[restrictions] access check failed', error instanceof Error ? error.name : 'UnknownError');
      return redirect(ACCESS_DENIED_PATH);
    }
  }

  if (!matches.length) {
    const response = redirect(next);
    clearAccessMarker(response);
    return response;
  }
  const response = redirect(ACCESS_DENIED_PATH);
  await applyAccessMarker(response, matches);
  await recordBlockedAttempt(matches, 'BLOCKED_ACCESS');
  return response;
}
