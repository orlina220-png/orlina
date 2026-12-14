import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PaymentsClient } from '@/components/admin/PaymentsClient';
import Link from '@/components/ui/IntentLink';
import type { Prisma } from '@prisma/client';

export const dynamic = 'force-dynamic';

const accountKeys = ['instapay_account', 'instapay_name', 'instapay_payment_link', 'wallet_number', 'wallet_name'];

export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const { page, status } = await searchParams;
  const currentPage = Math.min(5000, Math.max(1, Number.parseInt(page ?? '', 10) || 1));
  const pendingOnly = status === 'pending';
  const pageSize = 24;
  const where: Prisma.OrderWhereInput = {
      OR: [
        { paymentMethod: { in: ['INSTAPAY', 'WALLET'] } },
        { paymentMethod: 'COD', payment: { is: { proof: { isNot: null } } } },
      ],
      ...(pendingOnly && { paymentStatus: 'PENDING_REVIEW' }),
  };
  const [orders, total, settingsRecords] = await Promise.all([
    prisma.order.findMany({
    where,
    select: {
      id: true,
      orderNumber: true,
      customerName: true,
      primaryPhone: true,
      paymentMethod: true,
      finalTotal: true,
      requiredDeposit: true,
      verifiedDeposit: true,
      remainingDue: true,
      paymentStatus: true,
      createdAt: true,
      payment: {
        select: {
          id: true,
          amountClaimed: true,
          transferFromName: true,
          transferFromAccount: true,
          proof: {
            select: {
              id: true,
              originalFileName: true,
              fileSizeBytes: true,
            },
          },
        },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
  }),
    prisma.order.count({ where }),
    prisma.siteSetting.findMany({ where: { key: { in: accountKeys } }, select: { key: true, value: true } }),
  ]);
  const settings = settingsRecords.reduce((acc, s) => {
    acc[s.key] = s.value;
    return acc;
  }, {} as Record<string, string>);

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (number: number) => `/admin/payments?page=${number}${pendingOnly ? '&status=pending' : ''}`;
  return <>
    <nav aria-label="Payment filters" className="flex flex-wrap gap-3 py-2">
      <Link prefetch={false} href="/admin/payments" aria-current={pendingOnly ? undefined : 'page'} className="order-outline-button">All payments</Link>
      <Link prefetch={false} href="/admin/payments?status=pending" aria-current={pendingOnly ? 'page' : undefined} className="order-outline-button">Pending review</Link>
    </nav>
    <PaymentsClient
      key={`${currentPage}:${pendingOnly}:${orders.map(order => `${order.id}:${order.paymentStatus}`).join(',')}`}
      orders={orders.map((o) => ({
        ...o,
        createdAt: o.createdAt.toISOString(),
      }))}
      settings={settings}
    />
    <nav aria-label="Payment pages" className="flex items-center justify-between p-4">
      {currentPage > 1 && <Link prefetch={false} href={href(currentPage - 1)} className="order-outline-button">Previous</Link>}
      <span>Page {currentPage} of {pages} · {total} payments</span>
      {currentPage < pages && <Link prefetch={false} href={href(currentPage + 1)} className="order-outline-button">Next</Link>}
    </nav>
  </>;
}
