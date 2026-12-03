import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PaymentsClient } from '@/components/admin/PaymentsClient';

export const dynamic = 'force-dynamic';

export default async function AdminPaymentsPage() {
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');

  const orders = await prisma.order.findMany({
    where: {
      OR: [
        { paymentMethod: { in: ['INSTAPAY', 'WALLET'] } },
        { paymentMethod: 'COD', payment: { is: { proof: { isNot: null } } } },
      ],
    },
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
    orderBy: { createdAt: 'desc' },
  });

  const settingsRecords = await prisma.siteSetting.findMany({ where: { NOT: { key: { startsWith: 'promotion:' } } } });
  const settings = settingsRecords.reduce((acc, s) => {
    acc[s.key] = s.value;
    return acc;
  }, {} as Record<string, string>);

  return (
    <PaymentsClient
      orders={orders.map((o) => ({
        ...o,
        createdAt: o.createdAt.toISOString(),
      }))}
      settings={settings}
    />
  );
}
