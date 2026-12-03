import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { getShippingPolicy } from '@/lib/shipping-policy-server';
import { ShippingPolicyEditor } from '@/components/admin/ShippingPolicyEditor';

export const dynamic = 'force-dynamic';

export default async function AdminShippingPolicyPage() {
  if (!await getAdminSession()) redirect('/admin/login');
  const { policy, revision, updatedAt } = await getShippingPolicy();
  return <ShippingPolicyEditor initialPolicy={policy} initialRevision={revision} initialUpdatedAt={updatedAt} />;
}
