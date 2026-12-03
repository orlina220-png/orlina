import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { getReturnsPolicy } from '@/lib/returns-policy-server';
import { ReturnsPolicyEditor } from '@/components/admin/ReturnsPolicyEditor';

export const dynamic = 'force-dynamic';

export default async function AdminReturnsPolicyPage() {
  if (!await getAdminSession()) redirect('/admin/login');
  const { policy, revision, updatedAt } = await getReturnsPolicy();
  return <ReturnsPolicyEditor initialPolicy={policy} initialRevision={revision} initialUpdatedAt={updatedAt} />;
}
