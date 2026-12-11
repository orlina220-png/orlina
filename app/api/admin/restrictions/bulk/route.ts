import { NextResponse, type NextRequest } from 'next/server';
import { bulkBlockPhones, bulkSchema, liftRestrictions } from '@/lib/restrictions/admin';
import { forgetSiteRestrictionPresence } from '@/lib/restrictions/enforcement';
import { NO_STORE, readJson, requireRestrictionAdmin, restrictionErrorResponse } from '@/lib/restrictions/admin-request';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await requireRestrictionAdmin(request, { write: true });
  if ('error' in auth) return auth.error;
  try {
    const input = bulkSchema.parse(await readJson(request));
    const result = input.action === 'lift'
      ? await liftRestrictions(input.ids, auth.actor, input.reason ?? null, true)
      : await bulkBlockPhones(input, auth.actor);
    forgetSiteRestrictionPresence();
    return NextResponse.json({ success: true, ...result }, { headers: NO_STORE });
  } catch (error) {
    return restrictionErrorResponse(error);
  }
}
