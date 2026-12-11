import { NextResponse, type NextRequest } from 'next/server';
import { createRestriction, listFiltersSchema, listRestrictions, restrictionMetrics } from '@/lib/restrictions/admin';
import { forgetSiteRestrictionPresence } from '@/lib/restrictions/enforcement';
import { NO_STORE, readJson, requireRestrictionAdmin, restrictionErrorResponse } from '@/lib/restrictions/admin-request';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireRestrictionAdmin(request);
  if ('error' in auth) return auth.error;
  try {
    const filters = listFiltersSchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const withMetrics = request.nextUrl.searchParams.get('metrics') === '1';
    const [list, metrics] = await Promise.all([listRestrictions(filters), withMetrics ? restrictionMetrics() : null]);
    return NextResponse.json({ ...list, ...(metrics && { metrics }) }, { headers: NO_STORE });
  } catch (error) {
    return restrictionErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRestrictionAdmin(request, { write: true });
  if ('error' in auth) return auth.error;
  try {
    const restriction = await createRestriction(await readJson(request), auth.actor);
    forgetSiteRestrictionPresence();
    return NextResponse.json({ success: true, id: restriction.id }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return restrictionErrorResponse(error);
  }
}
