import { NextResponse, type NextRequest } from 'next/server';
import { exportRestrictionsCsv, listFiltersSchema } from '@/lib/restrictions/admin';
import { requireRestrictionAdmin, restrictionErrorResponse } from '@/lib/restrictions/admin-request';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireRestrictionAdmin(request, { exporting: true });
  if ('error' in auth) return auth.error;
  try {
    const filters = listFiltersSchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const csv = await exportRestrictionsCsv(filters, auth.actor);
    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="orlina-blacklist-${stamp}.csv"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return restrictionErrorResponse(error);
  }
}
