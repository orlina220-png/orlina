import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { getAdminCatalog, getAdminCatalogIndex } from '@/lib/admin-catalog';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: NextRequest) {
  if (!await getAdminSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  const params = request.nextUrl.searchParams;
  if (params.get('ids') === '1') {
    const { ids, total } = await getAdminCatalogIndex(params, true);
    return NextResponse.json({ ids, total }, { headers });
  }
  return NextResponse.json(await getAdminCatalog(params), { headers });
}
