'use client';

import { useState, type FormEvent } from 'react';
import Link from '@/components/ui/IntentLink';
import { ArrowDown, ArrowUp, ArrowUpRight, CheckCircle2, Globe2, MapPinned, Plus, Save, Sparkles, Trash2, Truck } from 'lucide-react';
import {
  shippingPolicySchema,
  type ShippingPolicy,
  type ShippingPolicyLanguage,
} from '@/lib/shipping-policy';

interface EditorProps {
  initialPolicy: ShippingPolicy;
  initialRevision: string | null;
  initialUpdatedAt: string | null;
}

export function ShippingPolicyEditor({ initialPolicy, initialRevision, initialUpdatedAt }: EditorProps) {
  const [policy, setPolicy] = useState(initialPolicy);
  const [savedPolicy, setSavedPolicy] = useState(initialPolicy);
  const [revision, setRevision] = useState(initialRevision);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [language, setLanguage] = useState<ShippingPolicyLanguage>('en');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [conflict, setConflict] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(false);
  const copy = policy[language];
  const dirty = JSON.stringify(policy) !== JSON.stringify(savedPolicy);

  function changeField(field: 'title' | 'intro', value: string) {
    setPolicy((current) => ({ ...current, [language]: { ...current[language], [field]: value } }));
    setSuccess('');
  }

  function changeSection(id: string, field: 'title' | 'body', value: string) {
    setPolicy((current) => ({
      ...current,
      [language]: {
        ...current[language],
        sections: current[language].sections.map((section) =>
          section.id === id ? { ...section, [field]: value } : section,
        ),
      },
    }));
    setSuccess('');
  }

  function addSection() {
    const id = `section-${crypto.randomUUID()}`;
    setPolicy((current) => ({
      en: { ...current.en, sections: [...current.en.sections, { id, title: '', body: '' }] },
      ar: { ...current.ar, sections: [...current.ar.sections, { id, title: '', body: '' }] },
    }));
    setSuccess('');
  }

  function removeSection(id: string) {
    setPolicy((current) => ({
      en: { ...current.en, sections: current.en.sections.filter((section) => section.id !== id) },
      ar: { ...current.ar, sections: current.ar.sections.filter((section) => section.id !== id) },
    }));
    setSuccess('');
  }

  function moveSection(index: number, direction: number) {
    setPolicy((current) => {
      const next = { ...current };
      for (const locale of ['en', 'ar'] as const) {
        const sections = [...current[locale].sections];
        [sections[index], sections[index + direction]] = [sections[index + direction], sections[index]];
        next[locale] = { ...current[locale], sections };
      }
      return next;
    });
    setSuccess('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');
    const validated = shippingPolicySchema.safeParse(policy);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      const missingLanguage = issue.path[0] === 'ar' ? 'ar' : 'en';
      setLanguage(missingLanguage);
      setError(`Please complete the required ${missingLanguage === 'ar' ? 'Arabic' : 'English'} text. ${issue.path.slice(1).join(' / ')}: ${issue.message}`);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/admin/shipping-policy', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policy: validated.data, revision }),
      });
      const data = await response.json();
      if (!response.ok) {
        setConflict(response.status === 409);
        throw new Error(data.error || 'Could not save your shipping policy.');
      }
      setPolicy(data.policy);
      setSavedPolicy(data.policy);
      setRevision(data.revision);
      setUpdatedAt(data.updatedAt);
      setConflict(false);
      setSuccess('Saved. Your shipping policy is now live on its page and product pages.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function loadLatest() {
    setLoadingLatest(true);
    setError('');
    try {
      const response = await fetch('/api/admin/shipping-policy', { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load the latest shipping policy.');
      const data = await response.json();
      setPolicy(data.policy);
      setSavedPolicy(data.policy);
      setRevision(data.revision);
      setUpdatedAt(data.updatedAt);
      setConflict(false);
      setSuccess('Latest saved copy loaded.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not reload.');
    } finally {
      setLoadingLatest(false);
    }
  }

  return (
    <div className="policy-editor-workspace shipping-policy-editor">
      <div className="workspace-page-heading shipping-policy-heading">
        <div className="shipping-policy-title">
          <span className="shipping-policy-icon"><Truck size={23} strokeWidth={1.4} /></span>
          <div>
            <span className="eyebrow">YOUR BOUTIQUE, ALL THE WAY TO THEIR DOOR</span>
            <h1 className="font-serif">Shipping & delivery.</h1>
            <p>Shape the delivery details customers see before they place an order. One save updates the policy page and product pages.</p>
          </div>
        </div>
        <button type="submit" form="shipping-policy-form" className="workspace-primary shipping-policy-save" disabled={saving || !dirty}>
          <Save size={15} />{saving ? 'Publishing…' : dirty ? 'Publish changes' : 'All changes saved'}
        </button>
      </div>

      <div className="policy-editor-toolbar">
        <div className="shipping-policy-languages">
          <span><Globe2 size={15} />Editing language</span>
          <div className="policy-language-tabs" aria-label="Editing language">
            <button type="button" onClick={() => setLanguage('en')} aria-pressed={language === 'en'}>English</button>
            <button type="button" onClick={() => setLanguage('ar')} aria-pressed={language === 'ar'}>العربية</button>
          </div>
        </div>
        <span className={`shipping-policy-save-state${dirty ? ' is-dirty' : ''}`}><i />{dirty ? 'Unpublished changes' : updatedAt ? `Last published ${new Date(updatedAt).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' })} · Cairo` : 'Default copy · not published yet'}</span>
        <Link className="shipping-policy-preview-link" href="/shipping-policy" target="_blank" rel="noopener noreferrer">Preview live page<ArrowUpRight size={14} /></Link>
      </div>

      {error && (
        <div className="policy-editor-feedback is-error" role="alert">
          <span>{error}</span>
          {conflict && <button type="button" onClick={loadLatest} disabled={loadingLatest}>{loadingLatest ? 'Loading…' : 'Discard draft & load latest'}</button>}
        </div>
      )}
      {success && <div className="policy-editor-feedback is-success" role="status"><CheckCircle2 size={17} /><span>{success}</span></div>}

      <div className="policy-editor-layout shipping-policy-layout">
        <form id="shipping-policy-form" onSubmit={save} noValidate>
          <fieldset disabled={saving || loadingLatest}>
            <section className="policy-editor-section shipping-policy-intro-card">
              <div className="shipping-policy-card-heading">
                <span>01</span>
                <div><h2>Set the first impression</h2><p>This title and introduction lead the live shipping policy page.</p></div>
              </div>
              <div className="policy-fields" dir={language === 'ar' ? 'rtl' : 'ltr'} lang={language}>
                <label htmlFor={`shipping-title-${language}`}>
                  <span>Page title<i aria-label="required">*</i></span>
                  <small>Keep it clear and easy for customers to recognize.</small>
                  <input id={`shipping-title-${language}`} value={copy.title} maxLength={160} onChange={(event) => changeField('title', event.target.value)} required />
                </label>
                <label htmlFor={`shipping-intro-${language}`}>
                  <span>Short introduction</span>
                  <small>Optional supporting line shown beneath the title.</small>
                  <textarea id={`shipping-intro-${language}`} rows={2} value={copy.intro} maxLength={600} onChange={(event) => changeField('intro', event.target.value)} />
                </label>
              </div>
            </section>

            <section className="policy-editor-section shipping-policy-sections-card">
              <div className="policy-section-heading">
                <div className="shipping-policy-card-heading">
                  <span>02</span>
                  <div><h2>Build your delivery story</h2><p>Each block becomes a clear section customers can scan. Use a new line to separate delivery areas.</p></div>
                </div>
                <button type="button" className="workspace-tool-button" onClick={addSection} disabled={policy.en.sections.length >= 12}><Plus size={15} />Add section</button>
              </div>
              <div className="policy-section-list">
                {copy.sections.map((section, index) => (
                  <article className="policy-section-item shipping-policy-section-item" key={section.id} dir={language === 'ar' ? 'rtl' : 'ltr'} lang={language}>
                    <div className="policy-section-item-toolbar">
                      <strong><MapPinned size={14} />Section {String(index + 1).padStart(2, '0')}</strong>
                      <div>
                        <button type="button" aria-label={`Move section ${index + 1} up`} disabled={index === 0} onClick={() => moveSection(index, -1)}><ArrowUp size={14} /></button>
                        <button type="button" aria-label={`Move section ${index + 1} down`} disabled={index === copy.sections.length - 1} onClick={() => moveSection(index, 1)}><ArrowDown size={14} /></button>
                        <button type="button" aria-label={`Remove section ${index + 1}`} disabled={copy.sections.length <= 1} onClick={() => removeSection(section.id)}><Trash2 size={14} /></button>
                      </div>
                    </div>
                    <label>
                      <span>Headline<i aria-label="required">*</i></span>
                      <small>A concise title makes this information easy to find.</small>
                      <input value={section.title} maxLength={200} onChange={(event) => changeSection(section.id, 'title', event.target.value)} required />
                    </label>
                    <label>
                      <span>Customer-facing details<i aria-label="required">*</i></span>
                      <small>Plain text; line breaks are preserved on the live page.</small>
                      <textarea rows={5} value={section.body} maxLength={6000} onChange={(event) => changeSection(section.id, 'body', event.target.value)} required />
                    </label>
                  </article>
                ))}
              </div>
            </section>
            <div className="policy-editor-submit">
              <span>{dirty ? 'Remember to save and publish your changes.' : 'Your published policy is up to date.'}</span>
              <button type="submit" className="workspace-primary" disabled={saving || !dirty}><Save size={15} />{saving ? 'Publishing…' : 'Save & publish text'}</button>
            </div>
          </fieldset>
        </form>
        <aside className="policy-preview">
          <div className="policy-preview-sticky shipping-policy-preview">
            <div className="shipping-policy-preview-top"><span><Sparkles size={14} />LIVE PREVIEW</span><small>{language === 'ar' ? 'العربية' : 'ENGLISH'}</small></div>
            <div className="shipping-policy-preview-body" dir={language === 'ar' ? 'rtl' : 'ltr'}>
              <div className="shipping-policy-preview-brand"><Truck size={16} /><span>ORLINO · BOUTIQUE SERVICES</span></div>
              <h2>{copy.title}</h2>
              {copy.intro && <p className="policy-preview-intro">{copy.intro}</p>}
              <div className="policy-preview-full">
                {copy.sections.map((section, index) => <section key={section.id}><span>{String(index + 1).padStart(2, '0')}</span><div><h3>{section.title}</h3><p>{section.body}</p></div></section>)}
              </div>
            </div>
            <Link href="/shipping-policy" target="_blank" rel="noopener noreferrer" className="shipping-policy-preview-footer">Open customer-facing page<ArrowUpRight size={14} /></Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
