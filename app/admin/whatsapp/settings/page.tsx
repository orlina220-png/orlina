import Link from '@/components/ui/IntentLink';
import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { getWhatsAppActivity, getWhatsAppHealth, whatsAppDate } from '@/lib/whatsapp-admin';
import { configuredTemplate, getWhatsAppSettings, REMINDER_HOURS } from '@/lib/whatsapp-settings';
import { whatsAppE164 } from '@/lib/whatsapp-meta';
import { WhatsAppActivity } from '@/components/admin/WhatsAppActivity';
import { WhatsAppSettingsForm } from '@/components/admin/WhatsAppSettingsForm';

export const dynamic = 'force-dynamic';

export default async function WhatsAppSettingsPage() {
  if (!(await getAdminSession())) redirect('/admin/login');
  const [settings, health, activity] = await Promise.all([getWhatsAppSettings(), getWhatsAppHealth(), getWhatsAppActivity()]);
  return <div className="whatsapp-workspace">
    <header className="workspace-page-heading">
      <div><h1>WhatsApp settings</h1><p>Set confirmation deadlines, reminders and approved templates.</p></div>
      <Link href="/admin/whatsapp" className="whatsapp-secondary">Back to confirmations</Link>
    </header>
    <section className="whatsapp-card" aria-labelledby="whatsapp-settings-health"><h2 id="whatsapp-settings-health">Connection and webhook</h2>
      <p>{health.configured ? 'Server credentials configured' : 'Server credentials required'}</p>
      <p>{health.connection ? `Last connection check ${health.connection.ok ? 'passed' : 'failed'} · ${whatsAppDate(health.connection.at)}` : 'API connection still to be tested'}</p>
      <p>{health.webhookAt ? `Last signed event · ${whatsAppDate(health.webhookAt)}` : 'Awaiting a signed event for this sender'}</p>
    </section>
    <WhatsAppSettingsForm initial={settings} fallbackTemplate={configuredTemplate()} reminderOptions={REMINDER_HOURS}
      testAvailable={health.configured && Boolean(whatsAppE164(process.env.WHATSAPP_TEST_RECIPIENT || ''))} />
    <WhatsAppActivity activity={activity} />
  </div>;
}
