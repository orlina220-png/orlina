'use client';

import { useState, type FormEvent } from 'react';
import Link from '@/components/ui/IntentLink';
import { Save, Plus, Trash2, ArrowUp, ArrowDown, ArrowUpRight, CheckCircle2, Globe2, MapPinned, RefreshCw, Sparkles } from 'lucide-react';
import { returnsPolicySchema, type ReturnsPolicy, type PolicyLanguage } from '@/lib/returns-policy';

interface EditorProps { initialPolicy: ReturnsPolicy; initialRevision: string | null; initialUpdatedAt: string | null; }

export function ReturnsPolicyEditor({ initialPolicy, initialRevision, initialUpdatedAt }: EditorProps) {
  const [policy, setPolicy] = useState(initialPolicy);
  const [savedPolicy, setSavedPolicy] = useState(initialPolicy);
  const [revision, setRevision] = useState(initialRevision);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [language, setLanguage] = useState<PolicyLanguage>('en');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [conflict, setConflict] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(false);
  const copy = policy[language];
  const dirty = JSON.stringify(policy) !== JSON.stringify(savedPolicy);

  function changeField(field: Exclude<keyof typeof copy, 'sections'>, value: string) {
    setPolicy((previous) => ({ ...previous, [language]: { ...previous[language], [field]: value } }));
    setSuccess('');
  }
  function changeSection(id: string, field: 'title' | 'body', value: string) {
    setPolicy((previous) => ({ ...previous, [language]: { ...previous[language], sections: previous[language].sections.map((section) => section.id === id ? { ...section, [field]: value } : section) } }));
    setSuccess('');
  }
  function addSection() {
    const id = `section-${crypto.randomUUID()}`;
    setPolicy((previous) => ({ en: { ...previous.en, sections: [...previous.en.sections, { id, title: '', body: '' }] }, ar: { ...previous.ar, sections: [...previous.ar.sections, { id, title: '', body: '' }] } }));
    setSuccess('');
  }
  function removeSection(id: string) {
    setPolicy((previous) => ({ en: { ...previous.en, sections: previous.en.sections.filter((section) => section.id !== id) }, ar: { ...previous.ar, sections: previous.ar.sections.filter((section) => section.id !== id) } }));
    setSuccess('');
  }
  function moveSection(index: number, direction: number) {
    setPolicy((previous) => {
      const next = { ...previous };
      for (const locale of ['en', 'ar'] as const) {
        const sections = [...previous[locale].sections];
        [sections[index], sections[index + direction]] = [sections[index + direction], sections[index]];
        next[locale] = { ...previous[locale], sections };
      }
      return next;
    });
    setSuccess('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(''); setSuccess('');
    const validated = returnsPolicySchema.safeParse(policy);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      const missingLanguage = issue.path[0] === 'ar' ? 'ar' : 'en';
      setLanguage(missingLanguage);
      setError(`Please complete the required ${missingLanguage === 'ar' ? 'Arabic' : 'English'} text. ${issue.path.slice(1).join(' / ')}: ${issue.message}`);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/admin/returns-policy', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ policy: validated.data, revision }) });
      const data = await response.json();
      if (!response.ok) { setConflict(response.status === 409); throw new Error(data.error || 'Could not save your text.'); }
      setPolicy(data.policy); setSavedPolicy(data.policy); setRevision(data.revision); setUpdatedAt(data.updatedAt); setConflict(false);
      setSuccess('Saved. Your text is live on the policy page, product pages, and checkout.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save. Please try again.'); }
    finally { setSaving(false); }
  }
  async function loadLatest() {
    setLoadingLatest(true); setError('');
    try {
      const response = await fetch('/api/admin/returns-policy', { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load the latest policy.');
      const data = await response.json();
      setPolicy(data.policy); setSavedPolicy(data.policy); setRevision(data.revision); setUpdatedAt(data.updatedAt); setConflict(false); setSuccess('Latest saved copy loaded.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not reload.'); }
    finally { setLoadingLatest(false); }
  }

  const fields = [
    { name: 'title', label: 'Policy page title', hint: 'The heading on the full Returns & Exchanges page.', max: 160, rows: 1 },
    { name: 'intro', label: 'Page introduction', hint: 'An optional short line below the page title.', max: 600, rows: 2 },
    { name: 'messageTitle', label: 'Message heading', hint: 'Shown above the returns message on product pages and checkout.', max: 160, rows: 1 },
    { name: 'message', label: 'Returns & exchanges message', hint: 'The same message appears on product pages and at checkout.', max: 2400, rows: 5 },
    { name: 'inspectionMessage', label: 'Inspection message at checkout', hint: 'The inspection note above the returns message in the checkout card.', max: 1200, rows: 3 },
  ] as const;

  return <div className="policy-editor-workspace shipping-policy-editor">
    <div className="workspace-page-heading shipping-policy-heading">
      <div className="shipping-policy-title">
        <span className="shipping-policy-icon"><RefreshCw size={22} strokeWidth={1.4} /></span>
        <div><span className="eyebrow">A LITTLE CLARITY, A LOT OF CARE</span><h1 className="font-serif">Returns & exchanges.</h1><p>Edit the customer-facing policy in English and Arabic. One save updates your policy page, product pages, and checkout.</p></div>
      </div>
      <button type="submit" form="returns-policy-form" className="workspace-primary shipping-policy-save" disabled={saving || !dirty}><Save size={15} />{saving ? 'Publishing…' : dirty ? 'Publish changes' : 'All changes saved'}</button>
    </div>
    <div className="policy-editor-toolbar">
      <div className="shipping-policy-languages"><span><Globe2 size={15} />Editing language</span><div className="policy-language-tabs" aria-label="Editing language"><button type="button" onClick={() => setLanguage('en')} aria-pressed={language === 'en'}>English</button><button type="button" onClick={() => setLanguage('ar')} aria-pressed={language === 'ar'}>العربية</button></div></div>
      <span className={`shipping-policy-save-state${dirty ? ' is-dirty' : ''}`}><i />{dirty ? 'Unpublished changes' : updatedAt ? `Last published ${new Date(updatedAt).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' })} · Cairo` : 'Default copy · not published yet'}</span>
      <Link className="shipping-policy-preview-link" href="/returns" target="_blank" rel="noopener noreferrer">Preview live page<ArrowUpRight size={14} /></Link>
    </div>
    {error && <div className="policy-editor-feedback is-error" role="alert"><span>{error}</span>{conflict && <button type="button" onClick={loadLatest} disabled={loadingLatest}>{loadingLatest ? 'Loading…' : 'Discard draft & load latest'}</button>}</div>}
    {success && <div className="policy-editor-feedback is-success" role="status"><CheckCircle2 size={17} /><span>{success}</span></div>}
    <div className="policy-editor-layout shipping-policy-layout">
      <form id="returns-policy-form" onSubmit={save} noValidate><fieldset disabled={saving || loadingLatest}>
        <section className="policy-editor-section shipping-policy-intro-card">
          <div className="shipping-policy-card-heading"><span>01</span><div><h2>Set the messages customers see</h2><p>Keep the short product message and full policy clear and consistent.</p></div></div>
          <div className="policy-fields" dir={language === 'ar' ? 'rtl' : 'ltr'} lang={language}>{fields.map((field) => <label key={field.name} htmlFor={`policy-${language}-${field.name}`}><span>{field.label}{field.name !== 'intro' && <i aria-label="required">*</i>}</span><small>{field.hint}</small>{field.rows === 1 ? <input id={`policy-${language}-${field.name}`} value={copy[field.name]} maxLength={field.max} onChange={(event) => changeField(field.name, event.target.value)} required /> : <textarea id={`policy-${language}-${field.name}`} rows={field.rows} value={copy[field.name]} maxLength={field.max} onChange={(event) => changeField(field.name, event.target.value)} required={field.name !== 'intro'} />}</label>)}</div>
        </section>
        <section className="policy-editor-section shipping-policy-sections-card">
          <div className="policy-section-heading"><div className="shipping-policy-card-heading"><span>02</span><div><h2>Build your full policy</h2><p>Add, remove, or reorder matching sections in English and Arabic.</p></div></div><button type="button" className="workspace-tool-button" onClick={addSection} disabled={copy.sections.length >= 12}><Plus size={15} />Add section</button></div>
          <div className="policy-section-list">{copy.sections.map((section, index) => <article className="policy-section-item shipping-policy-section-item" key={section.id} dir={language === 'ar' ? 'rtl' : 'ltr'} lang={language}><div className="policy-section-item-toolbar"><strong><MapPinned size={14} />Section {String(index + 1).padStart(2, '0')}</strong><div><button type="button" onClick={() => moveSection(index, -1)} disabled={index === 0} aria-label={`Move section ${index + 1} up`}><ArrowUp size={14} /></button><button type="button" onClick={() => moveSection(index, 1)} disabled={index === copy.sections.length - 1} aria-label={`Move section ${index + 1} down`}><ArrowDown size={14} /></button><button type="button" onClick={() => removeSection(section.id)} disabled={copy.sections.length <= 1} aria-label={`Remove section ${index + 1}`}><Trash2 size={14} /></button></div></div><label><span>Section headline<i aria-label="required">*</i></span><small>A concise title makes this information easy to find.</small><input value={section.title} maxLength={200} onChange={(event) => changeSection(section.id, 'title', event.target.value)} required /></label><label><span>Customer-facing details<i aria-label="required">*</i></span><small>Plain text; line breaks are kept on the live page.</small><textarea rows={5} value={section.body} maxLength={6000} onChange={(event) => changeSection(section.id, 'body', event.target.value)} required /></label></article>)}</div>
        </section>
        <div className="policy-editor-submit"><button type="button" disabled={!dirty} onClick={() => { setPolicy(savedPolicy); setError(''); setSuccess(''); }}>Discard unpublished edits</button><button type="submit" className="workspace-primary" disabled={saving || !dirty}><Save size={15} />{saving ? 'Publishing…' : 'Save & publish text'}</button></div>
      </fieldset></form>
      <aside className="policy-preview"><div className="policy-preview-sticky shipping-policy-preview">
        <div className="shipping-policy-preview-top"><span><Sparkles size={14} />LIVE PREVIEW</span><small>{language === 'ar' ? 'العربية' : 'ENGLISH'}</small></div>
        <div className="shipping-policy-preview-body" dir={language === 'ar' ? 'rtl' : 'ltr'}>
          <div className="shipping-policy-preview-brand"><RefreshCw size={15} /><span>ORLINO · CLIENT CARE</span></div>
          <h2>{copy.title}</h2>{copy.intro && <p className="policy-preview-intro">{copy.intro}</p>}
          <div className="policy-preview-message"><span>{language === 'ar' ? 'الرسالة المختصرة' : 'CUSTOMER POLICY MESSAGE'}</span><h2>{copy.messageTitle}</h2><p>{copy.message}</p></div>
          {copy.inspectionMessage && <div className="policy-preview-message returns-inspection-preview"><span>{language === 'ar' ? 'ملاحظة المعاينة عند الدفع' : 'CHECKOUT INSPECTION NOTE'}</span><p>{copy.inspectionMessage}</p></div>}
          <div className="policy-preview-full">{copy.sections.map((section, index) => <section key={section.id}><span>{String(index + 1).padStart(2, '0')}</span><div><h3>{section.title}</h3><p>{section.body}</p></div></section>)}</div>
        </div>
        <Link href="/returns" target="_blank" rel="noopener noreferrer" className="shipping-policy-preview-footer">Open customer-facing page<ArrowUpRight size={14} /></Link>
      </div></aside>
    </div>
  </div>;
}
