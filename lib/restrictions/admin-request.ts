import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { getAdminSession, type AdminSessionPayload } from '@/lib/auth';
import { readDeviceId, trustedClientIp } from '@/lib/request-identity';
import { adminSelfHashes, type AdminActor } from './admin';
import { RestrictionInputError } from './policy';

/**
 * Shared guard for the blacklist admin API: an administrator session (role ADMIN, checked on the
 * server for every request), a same-origin check on writes (CSRF), and no caching.
 * ADMIN is the only administrator role in ORLINA, so it holds both the manage and export rights.
 */
export const NO_STORE = { 'Cache-Control': 'private, no-store' };

export function canManageRestrictions(session: AdminSessionPayload | null): session is AdminSessionPayload {
  return session?.role === 'ADMIN';
}

export function canExportRestrictions(session: AdminSessionPayload | null): session is AdminSessionPayload {
  return session?.role === 'ADMIN';
}

export type RestrictionAdminAuth = { error: NextResponse } | { session: AdminSessionPayload; actor: AdminActor };

export async function requireRestrictionAdmin(request: NextRequest, { write = false, exporting = false } = {}): Promise<RestrictionAdminAuth> {
  const session = await getAdminSession();
  const allowed = exporting ? canExportRestrictions(session) : canManageRestrictions(session);
  if (!allowed || !session) {
    return { error: NextResponse.json({ error: 'Administrator session required.' }, { status: 401, headers: NO_STORE }) };
  }
  if (write) {
    const origin = request.headers.get('origin');
    if (origin && origin !== request.nextUrl.origin) {
      return { error: NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403, headers: NO_STORE }) };
    }
  }
  const actor: AdminActor = {
    email: session.email,
    selfHashes: adminSelfHashes({ email: session.email, ip: trustedClientIp(request.headers), deviceId: readDeviceId(request) }),
  };
  return { session, actor };
}

export function restrictionErrorResponse(error: unknown) {
  if (error instanceof RestrictionInputError) return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    return NextResponse.json({ error: issue ? `${issue.path.join('.') || 'input'}: ${issue.message}` : 'Invalid input.' }, { status: 400, headers: NO_STORE });
  }
  console.error('[restrictions] admin request failed', error instanceof Error ? error.name : 'UnknownError');
  return NextResponse.json({ error: 'The blacklist could not be updated. Please try again.' }, { status: 500, headers: NO_STORE });
}

export async function readJson(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new RestrictionInputError('Invalid request body.');
  }
}
