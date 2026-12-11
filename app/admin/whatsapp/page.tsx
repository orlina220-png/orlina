import Link from '@/components/ui/IntentLink';
import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { getWhatsAppActivity, getWhatsAppHealth, getWhatsAppSummary, whatsAppDate } from '@/lib/whatsapp-admin';
import { getWhatsAppSettings } from '@/lib/whatsapp-settings';
import { WhatsAppActivity } from '@/components/admin/WhatsAppActivity';
import { WhatsAppRefresh } from '@/components/admin/WhatsAppRefresh';

export const dynamic = 'force-dynamic';

export default async function WhatsAppDashboard() {
  if (!(await getAdminSession())) redirect('/admin/login');
  const [summary, settings, health, activity] = await Promise.all([
    getWhatsAppSummary(), getWhatsAppSettings(), getWhatsAppHealth(), getWhatsAppActivity(),
  ]);
  const rate = (count: number) => summary.eligible ? `${(100 * count / summary.eligible).toFixed(1)}%` : '—';
  const metrics = [
    ['Messages sent', summary.sent], ['Delivered', summary.delivered], ['Read', summary.read], ['Failed', summary.failed],
    ['Confirmed orders', summary.confirmed], ['Cancelled orders', summary.cancelled], ['Pending now', summary.pending],
    ['Confirmation rate', rate(summary.confirmed)], ['Cancellation rate', rate(summary.cancelled)],
    ['Average confirmation time', summary.averageMinutes === null ? '—' : `${Math.round(summary.averageMinutes)} min`],
  ];
  return <div className="whatsapp-workspace">
    <header className="workspace-page-heading">
      <div><h1>WhatsApp confirmations</h1><p>Review customer responses and message delivery over the last 30 days.</p></div>
      <Link href="/admin/whatsapp/settings" className="workspace-primary">WhatsApp settings</Link>
    </header>
    <section className="whatsapp-card whatsapp-health" aria-label="WhatsApp health">
      <div><h2>{settings.enabled ? 'Integration enabled' : 'Integration disabled'}</h2>
        <p>{health.connection ? `Last API check ${health.connection.ok ? 'passed' : 'failed'} · ${whatsAppDate(health.connection.at)}`
          : health.configured ? 'Credentials configured · API connection check pending' : 'Server credentials required'}</p>
        <p>{health.webhookAt ? `Last signed webhook · ${whatsAppDate(health.webhookAt)}` : 'Awaiting a signed webhook from Meta'}</p></div>
      <WhatsAppRefresh />
    </section>
    <dl className="whatsapp-metrics">
      {metrics.map(([label, value]) => <div className="whatsapp-card" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      <div className="whatsapp-card"><dt>Estimated messaging cost</dt><dd className="whatsapp-cost">Unavailable</dd>
        <p>{summary.billed} delivered messages classified as billable by Meta. Account rate data required.</p></div>
    </dl>
    <WhatsAppActivity activity={activity} />
  </div>;
}
