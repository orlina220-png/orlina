'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { WhatsAppSettings } from '@/lib/whatsapp-settings';

const toggles = [
  ['enabled', 'Enable WhatsApp'],
  ['automaticConfirmation', 'Send confirmations automatically'],
  ['automaticReminders', 'Send reminders automatically'],
  ['autoCancel', 'Cancel eligible cash orders after expiration'],
  ['allowUnconfirmedShipping', 'Allow dispatch without WhatsApp confirmation'],
] as const;

export function WhatsAppSettingsForm({ initial, fallbackTemplate, reminderOptions, testAvailable }: {
  initial: WhatsAppSettings; fallbackTemplate: string; reminderOptions: readonly WhatsAppSettings['reminderHours'][]; testAvailable: boolean;
}) {
  const router = useRouter();
  const [settings, setSettings] = useState(initial);
  const [approved, setApproved] = useState<string[]>([]);
  const [pending, setPending] = useState<'save' | 'connection' | 'test' | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function update<Key extends keyof WhatsAppSettings>(key: Key, value: WhatsAppSettings[Key]) {
    setSettings(current => ({ ...current, [key]: value }));
  }

  async function request(action: NonNullable<typeof pending>) {
    setPending(action);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/admin/whatsapp/settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'save' ? { action, settings } : { action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The request failed.');
      if (action === 'connection') {
        const templates: { name: string; language: string }[] = result.templates;
        const bilingual = templates.filter(item => item.language === 'ar' && templates.some(other => other.name === item.name && other.language === 'en_US'));
        setApproved(bilingual.map(item => item.name));
        setMessage(bilingual.length ? 'Meta connection verified. Approved bilingual templates are available below.' : 'Meta connection verified. No compatible bilingual templates are approved yet.');
      } else setMessage(action === 'save' ? 'Settings saved.' : 'Meta accepted the message for the configured test recipient.');
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request failed.');
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void request('save');
  }

  return <form className="whatsapp-card" onSubmit={submit} aria-label="WhatsApp settings">
    <h2>Order confirmation policy</h2>
    <div className="whatsapp-settings-grid">
      {toggles.map(([key, label]) => <label key={key} className="whatsapp-toggle">
        <input type="checkbox" checked={settings[key]} onChange={event => update(key, event.target.checked)} /> {label}
      </label>)}
    </div>
    <p>Automatic cancellation requires a delivered request and applies only to cash orders without an upfront payment.</p>
    <div className="whatsapp-settings-grid">
      <label>Reminder delay<select value={settings.reminderHours} onChange={event => update('reminderHours', Number(event.target.value) as WhatsAppSettings['reminderHours'])}>
        {reminderOptions.map(hours => <option key={hours} value={hours}>{hours} {hours === 1 ? 'hour' : 'hours'}</option>)}
      </select></label>
      <label>Maximum reminder attempts<input required type="number" min={0} max={5} value={settings.maxReminders}
        onChange={event => update('maxReminders', event.target.valueAsNumber)} /></label>
      <label>Confirmation expiration (hours)<input required type="number" min={1} max={168} value={settings.expirationHours}
        onChange={event => update('expirationHours', event.target.valueAsNumber)} /></label>
      <label>Default language<select value={settings.defaultLanguage} onChange={event => update('defaultLanguage', event.target.value as WhatsAppSettings['defaultLanguage'])}>
        <option value="ar">Arabic</option><option value="en_US">English (US)</option>
      </select></label>
      <label>Confirmation template<input list="whatsapp-approved-templates" value={settings.templateName} placeholder={fallbackTemplate || 'Approved template name'}
        pattern="[a-z0-9_]*" maxLength={512} onChange={event => update('templateName', event.target.value)} /></label>
      <label>Reminder template<input list="whatsapp-approved-templates" value={settings.reminderTemplateName} placeholder="Use the confirmation template"
        pattern="[a-z0-9_]*" maxLength={512} onChange={event => update('reminderTemplateName', event.target.value)} /></label>
      <datalist id="whatsapp-approved-templates">{approved.map(name => <option key={name} value={name} />)}</datalist>
    </div>
    <div className="whatsapp-actions">
      <button type="submit" className="workspace-primary" disabled={Boolean(pending)}>{pending === 'save' ? 'Saving…' : 'Save settings'}</button>
      <button type="button" className="whatsapp-secondary" disabled={Boolean(pending)} onClick={() => void request('connection')}>
        {pending === 'connection' ? 'Checking…' : 'Test API connection'}
      </button>
      <button type="button" className="whatsapp-secondary" disabled={Boolean(pending) || !testAvailable} onClick={() => void request('test')}>
        {pending === 'test' ? 'Sending…' : 'Send test message'}
      </button>
    </div>
    {!testAvailable && <p>Set a server-side test recipient to enable test messages.</p>}
    {message && <p className="whatsapp-feedback" role="status">{message}</p>}
    {error && <p className="whatsapp-feedback whatsapp-error" role="alert">{error}</p>}
  </form>;
}
