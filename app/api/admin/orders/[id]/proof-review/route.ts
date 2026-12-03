import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { roundEgp } from '@/lib/money';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession();
    const { id: orderId } = await params;
    const body = await req.json();
    const { action, notes } = body; // action: 'APPROVE' | 'REJECT'

    if (!['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json({ error: 'Action must be APPROVE or REJECT' }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payment: true,
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    if (!order.payment) {
      return NextResponse.json({ error: 'No payment record associated with this order' }, { status: 400 });
    }

    const previousStatus = order.payment.status;
    const newStatus = action === 'APPROVE' ? 'VERIFIED' : 'REJECTED';
    const amountVerified = action === 'APPROVE' ? order.payment.amountClaimed : 0;
    const updatedRemainingDue = roundEgp(Math.max(0, order.finalTotal - amountVerified));

    const reviewed = await prisma.$transaction(async (tx) => {
      // Claim the same order revision used for the payment calculation.
      const claim = await tx.order.updateMany({
        where: { id: order.id, updatedAt: order.updatedAt },
        data: {
          paymentStatus: newStatus,
          verifiedDeposit: amountVerified,
          remainingDue: updatedRemainingDue,
          updatedAt: new Date(Math.max(Date.now(), order.updatedAt.getTime() + 1)),
        },
      });
      if (claim.count !== 1) return false;

      await tx.payment.update({
        where: { id: order.payment!.id },
        data: {
          status: newStatus,
          amountVerified,
          reviewerName: session.name,
          reviewerNotes: notes?.trim() || null,
          reviewedAt: new Date(),
        },
      });

      await tx.paymentVerificationEvent.create({
        data: {
          paymentId: order.payment!.id,
          previousStatus,
          newStatus,
          adminEmail: session.email,
          reason: notes?.trim() || (action === 'APPROVE' ? 'Deposit transfer confirmed in merchant account' : 'Deposit transfer could not be verified'),
        },
      });

      // 4. Record AdminAuditLog
      await tx.adminAuditLog.create({
        data: {
          adminEmail: session.email,
          action: `PAYMENT_PROOF_${action}`,
          entityType: 'Order',
          entityId: order.id,
          detailsJson: JSON.stringify({
            orderNumber: order.orderNumber,
            amountClaimed: order.payment!.amountClaimed,
            amountVerified,
            notes,
          }),
        },
      });
      return true;
    });

    if (!reviewed) return NextResponse.json({ error: 'This order has changed. Reload before reviewing the payment.' }, { status: 409 });

    return NextResponse.json({
      success: true,
      orderStatus: order.orderStatus,
      paymentStatus: newStatus,
      verifiedDeposit: amountVerified,
      remainingDue: updatedRemainingDue,
    });
  } catch (err: unknown) {
    console.error('Proof review error:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json({ error: 'Failed to update payment review status' }, { status: 500 });
  }
}
