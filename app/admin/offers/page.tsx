import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { readOffers } from '@/lib/offers-server';
import { OffersClient } from '@/components/admin/OffersClient';

export const dynamic = 'force-dynamic';
export default async function AdminOffersPage() {
  if (!await getAdminSession()) redirect('/admin/login');
  return <OffersClient initialOffers={await readOffers()} />;
}
