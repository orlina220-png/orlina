import Link from '@/components/ui/IntentLink';
import { type getWhatsAppActivity, whatsAppDate, whatsAppLabel } from '@/lib/whatsapp-admin';

export function WhatsAppActivity({ activity }: { activity: Awaited<ReturnType<typeof getWhatsAppActivity>> }) {
  return <section className="whatsapp-card" aria-labelledby="whatsapp-activity">
    <h2 id="whatsapp-activity">Messaging activity</h2>
    {activity.length === 0 ? <p>No messages have been queued.</p> : <ul className="whatsapp-history">
      {activity.map(message => {
        const order = message.confirmation.order;
        return <li key={message.id}>
          <div><Link href={`/admin/orders/${order.id}`}>#{order.orderNumber}</Link> · {whatsAppLabel(message.kind)}
            {message.templateName && <small>{message.templateName}</small>}
            {message.lastError && <small>{message.lastError}</small>}
          </div>
          <div><span className="whatsapp-badge">{whatsAppLabel(message.status)}</span><small>{whatsAppDate(message.createdAt)}</small></div>
        </li>;
      })}
    </ul>}
  </section>;
}
