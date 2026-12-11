import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { liftRestrictions } from '@/lib/restrictions/admin';
import { NO_STORE, readJson, requireRestrictionAdmin, restrictionErrorResponse } from '@/lib/restrictions/admin-request';

export const dynamic = 'force-dynamic';

const liftSchema = z.object({ reason: z.string().trim().max(300).optional().nullable() }).strict();

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRestrictionAdmin(request, { write: true });
  if ('error' in auth) return auth.error;
  try {
    const { reason } = liftSchema.parse(await readJson(request));
    const result = await liftRestrictions([(await params).id], auth.actor, reason ?? null);
    if (!result.lifted) return NextResponse.json({ error: 'This restriction is not active.' }, { status: 409, headers: NO_STORE });
    return NextResponse.json({ success: true, ...result }, { headers: NO_STORE });
  } catch (error) {
    return restrictionErrorResponse(error);
  }
}
