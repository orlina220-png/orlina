import type { Order, WhatsAppMessage, WhatsAppOrderConfirmation } from '@prisma/client';
import { whatsAppDate, whatsAppLabel } from '@/lib/whatsapp-admin';
import { whatsAppE164 } from '@/lib/whatsapp-meta';
import { acceptsCustomerDecision, canResendWhatsAppConfirmation, hasUpfrontPayment, hasWhatsAppConsent } from '@/lib/whatsapp-orders';
import { WhatsAppOrderActions } from '@/components/admin/WhatsAppOrderActions';
import { WhatsAppRefresh } from '@/components/admin/WhatsAppRefresh';

type Message = Pick<WhatsAppMessage, 'id' | 'kind' | 'status' | 'templateName' | 'category' | 'pricingType' | 'createdAt' | 'sentAt' | 'deliveredAt' | 'readAt' | 'failedAt' | 'lastError' | 'errorCode'>;

export function WhatsAppOrderPanel({ order, confirmation, messages, enabled }: {
  order: Order; confirmation: WhatsAppOrderConfirmation | null; messages: Message[]; enabled: boolean;
}) {
  const latest = messages[0] ?? (confirmation?.messageId || confirmation?.lastError ? confirmation : null);
  const canCancel = ['PENDING', 'CONFIRMED'].includes(order.orderStatus);
  const canConfirm = order.orderStatus === 'PENDING' && confirmation?.responseStatus !== 'CONFIRMED';
  const status = confirmation?.responseStatus || 'NOT_REQUESTED';
  const confirmationOrder = { ...order, whatsAppConfirmation: confirmation };
  const resendUnavailable = !hasWhatsAppConsent(confirmationOrder) ? 'The customer needs active WhatsApp consent for this phone number.'
    : !enabled ? 'WhatsApp messaging is disabled in settings.'
      : !canResendWhatsAppConfirmation(confirmationOrder) ? 'Only pending orders awaiting a WhatsApp confirmation can be resent.' : '';
  const fields = [
    ['Confirmation', whatsAppLabel(status)], ['Message status', whatsAppLabel(latest?.status)],
    ['Customer response', whatsAppLabel(confirmation?.customerResponse)], ['Source', whatsAppLabel(confirmation?.responseSource)],
    ['Confirmed', whatsAppDate(confirmation?.confirmedAt)], ['Cancelled', whatsAppDate(confirmation?.cancelledAt ?? order.cancelledAt)],
    ['Confirmation deadline', whatsAppDate(confirmation?.expiresAt)], ['Reminders queued', confirmation?.reminderCount ?? 0],
    ['Consent', confirmation?.consentRevokedAt ? 'Withdrawn' : confirmation?.consentAt ? `Recorded ${whatsAppDate(confirmation.consentAt)}` : 'No opt-in recorded'],
  ];

  return <section className="whatsapp-card whatsapp-order-panel" aria-labelledby="order-whatsapp">
    <header className="whatsapp-health"><div><h2 id="order-whatsapp">WhatsApp confirmation</h2>
      {order.orderStatus === 'CANCELLED' && hasUpfrontPayment(order) && <p>Review the transfer and record any refund through the existing order workflow.</p>}
    </div><WhatsAppRefresh orderId={order.id} /></header>
    <dl className="whatsapp-order-fields">
      {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <WhatsAppOrderActions id={order.id} updatedAt={order.updatedAt.toISOString()} chat={whatsAppE164(order.primaryPhone).slice(1)}
      canCancel={canCancel} canConfirm={canConfirm} resendUnavailable={resendUnavailable}
      canRemind={enabled && acceptsCustomerDecision(confirmationOrder, new Date())} />
    {latest?.lastError && <p className="whatsapp-feedback whatsapp-error">{latest.lastError}</p>}
    <details className="whatsapp-timeline" open={messages.length > 0}>
      <summary>Message history and delivery timeline</summary>
      {messages.length === 0 && !latest && <p>No WhatsApp messages for this order.</p>}
      {(messages.length ? messages : latest ? [{ ...latest, kind: 'Legacy confirmation', category: null, pricingType: null,
        templateName: null, errorCode: null, failedAt: null }] : []).map(message => <article key={message.id}>
        <h3>{whatsAppLabel(message.kind)} <span className="whatsapp-badge">{whatsAppLabel(message.status)}</span></h3>
        <p>{[message.templateName, whatsAppLabel(message.category), message.pricingType && whatsAppLabel(message.pricingType)].filter(value => value && value !== '—').join(' · ')}</p>
        <dl className="whatsapp-order-fields">
          {([['Queued', message.createdAt], ['Sent', message.sentAt], ['Delivered', message.deliveredAt], ['Read', message.readAt], ['Failed', message.failedAt]] as const)
            .filter(([, date]) => date).map(([label, date]) => <div key={label}><dt>{label}</dt><dd>{whatsAppDate(date)}</dd></div>)}
        </dl>
        {message.lastError && <p className="whatsapp-error">{message.lastError}{message.errorCode && ` · Code ${message.errorCode}`}</p>}
      </article>)}
    </details>
  </section>;
}
