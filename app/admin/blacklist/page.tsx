import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Prisma } from '@prisma/client';
import { getAdminSession } from '@/lib/auth';
import { listFiltersSchema, listRestrictions, restrictionMetrics } from '@/lib/restrictions/admin';
import { BlacklistClient } from '@/components/admin/blacklist/BlacklistClient';
import type { RestrictionRowView } from '@/components/admin/blacklist/shared';

export const metadata: Metadata = { title: 'Customer blacklist' };
export const dynamic = 'force-dynamic';

type InitialList = { rows: RestrictionRowView[]; total: number; page: number; pageSize: number };
type InitialData = { list: InitialList; metrics: Awaited<ReturnType<typeof restrictionMetrics>> } | null;

/** Initial page data, or null while the database has not received the restrictions upgrade. */
async function loadInitialData(): Promise<InitialData> {
  try {
    const [list, metrics] = await Promise.all([listRestrictions(listFiltersSchema.parse({})), restrictionMetrics()]);
    // Dates become ISO strings exactly as the JSON API returns them.
    return { list: JSON.parse(JSON.stringify(list)) as InitialList, metrics };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021') return null;
    if (error instanceof Error && /CustomerRestriction/.test(error.message) && /does not exist/.test(error.message)) return null;
    throw error;
  }
}

export default async function AdminBlacklistPage() {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const data = await loadInitialData();
  return <BlacklistClient initialList={data?.list ?? null} initialMetrics={data?.metrics ?? null} unavailable={!data} />;
}
