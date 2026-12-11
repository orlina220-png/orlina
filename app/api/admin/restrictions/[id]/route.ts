import { NextResponse, type NextRequest } from 'next/server';
import { getRestrictionDetail, updateRestriction } from '@/lib/restrictions/admin';
import { forgetSiteRestrictionPresence } from '@/lib/restrictions/enforcement';
import { NO_STORE, readJson, requireRestrictionAdmin, restrictionErrorResponse } from '@/lib/restrictions/admin-request';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRestrictionAdmin(request);
  if ('error' in auth) return auth.error;
  try {
    const detail = await getRestrictionDetail((await params).id);
    if (!detail) return NextResponse.json({ error: 'Restriction not found.' }, { status: 404, headers: NO_STORE });
    return NextResponse.json(detail, { headers: NO_STORE });
  } catch (error) {
    return restrictionErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRestrictionAdmin(request, { write: true });
  if ('error' in auth) return auth.error;
  try {
    await updateRestriction((await params).id, await readJson(request), auth.actor);
    forgetSiteRestrictionPresence();
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return restrictionErrorResponse(error);
  }
}
