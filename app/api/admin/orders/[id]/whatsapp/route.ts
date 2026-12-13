import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { revalidateStorefrontStock } from '@/lib/catalog-cache';
import { isWhatsAppAdminOrigin } from '@/lib/whatsapp-admin';
import { dispatchWhatsAppOrderConfirmation, queueOrderTemplate, TEMPLATE_KINDS } from '@/lib/whatsapp-delivery';
import { acceptsCustomerDecision, applyWhatsAppOrderDecision, canResendWhatsAppConfirmation, lockWhatsAppOrder, WhatsAppOrderError } from '@/lib/whatsapp-orders';
import { getWhatsAppSettings, HOUR } from '@/lib/whatsapp-settings';

const schema = z.object({ action: z.enum(['RESEND', 'REMINDER', 'CONFIRM', 'CANCEL']), expectedUpdatedAt: z.iso.datetime() }).strict();
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!session || session.role !== 'ADMIN') return reply({ error: 'Unauthorized' }, 401);
  if (!isWhatsAppAdminOrigin(request)) return reply({ error: 'Forbidden' }, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: 'Check the action and reload this order.' }, 400);
  const { id } = await params;
  const { action, expectedUpdatedAt } = parsed.data;

  try {
    const result = await prisma.$transaction(async tx => {
      const order = await lockWhatsAppOrder(tx, id);
      if (!order) return null;
      if (order.updatedAt.toISOString() !== expectedUpdatedAt) throw new WhatsAppOrderError('The order changed. Refresh before trying again.');
      const now = new Date();
      if (action === 'CONFIRM' || action === 'CANCEL') {
        const decision = await applyWhatsAppOrderDecision(tx, order, { action, source: 'ADMIN', adminEmail: session.email, now });
        if (!decision) throw new WhatsAppOrderError('This order is no longer eligible for this action.');
        return { ...decision, messageId: null };
      }

      const confirmation = order.whatsAppConfirmation;
      const settings = await getWhatsAppSettings(tx);
      const activeConfirmation = acceptsCustomerDecision(order, now);
      const canSend = action === 'RESEND' ? canResendWhatsAppConfirmation(order) : activeConfirmation;
      if (!settings.enabled || !confirmation || !canSend) {
        throw new WhatsAppOrderError('WhatsApp messaging must be enabled and the order must be eligible with active customer consent.');
      }
      const renew = action === 'RESEND' && !activeConfirmation;
      const last = await tx.whatsAppMessage.findFirst({ where: { orderId: id, kind: { in: TEMPLATE_KINDS }, revision: confirmation.revision }, orderBy: { createdAt: 'desc' } });
      if (last && (['SENDING', 'UNKNOWN'].includes(last.status) || (last.status === 'QUEUED' && !renew))) {
        throw new WhatsAppOrderError('The previous send is queued or its delivery outcome is pending.');
      }
      if (last && last.createdAt.getTime() > now.getTime() - HOUR / 12) throw new WhatsAppOrderError('Wait five minutes between sends for this order.');
      if (action === 'REMINDER' && (!last?.sentAt || confirmation.reminderCount >= settings.maxReminders)) {
        throw new WhatsAppOrderError('Send the initial confirmation first and check the reminder limit.');
      }
      const sequence = await tx.whatsAppMessage.count({ where: { orderId: id, kind: { in: ['RESEND', 'MANUAL_REMINDER'] } } });
      const updatedConfirmation = await tx.whatsAppOrderConfirmation.update({ where: { orderId: id }, data: { nextReminderAt: null,
        ...(renew && {
          responseStatus: 'PENDING', responseSource: null, revision: { increment: 1 },
          expiresAt: new Date(now.getTime() + settings.expirationHours * HOUR),
        }),
        ...(action === 'REMINDER' && { reminderCount: { increment: 1 } }) } });
      const message = await queueOrderTemplate(tx, updatedConfirmation, settings, action === 'RESEND' ? 'RESEND' : 'MANUAL_REMINDER', `manual:${id}:${sequence + 1}`);
      await tx.adminAuditLog.create({ data: { adminEmail: session.email, action: `WHATSAPP_${action}_QUEUED`, entityType: 'Order', entityId: id } });
      return { messageId: message.id, stock: [], refundReview: false };
    });
    if (!result) return reply({ error: 'Order not found.' }, 404);
    revalidatePath(`/admin/orders/${id}`);
    revalidatePath('/admin/orders');
    revalidatePath('/admin/whatsapp');
    await revalidateStorefrontStock(result.stock).catch(() => console.error(JSON.stringify({ event: 'whatsapp_stock_refresh_failed' })));
    const { messageId } = result;
    if (messageId) after(() => dispatchWhatsAppOrderConfirmation(id, messageId).catch(() => console.error(JSON.stringify({ event: 'whatsapp_admin_dispatch_failed' }))));
    return reply({ success: true, queued: Boolean(messageId), refundReview: result.refundReview });
  } catch (error) {
    if (error instanceof WhatsAppOrderError) return reply({ error: error.message }, 409);
    console.error(JSON.stringify({ event: 'whatsapp_admin_order_action_failed' }));
    return reply({ error: 'The order action could not be completed.' }, 500);
  }
}
