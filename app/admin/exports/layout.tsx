import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';

export default async function AdminExportsLayout({ children }: { children: ReactNode }) {
  if (!await getAdminSession()) redirect('/admin/login');
  return children;
}
