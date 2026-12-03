'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Clock3, LoaderCircle, Plus, Save, Trash2, Truck, Wallet } from 'lucide-react';
import { DELIVERY_TIME_AR, DELIVERY_TIME_EN } from '@/lib/delivery-time';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';

interface Governorate {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  shippingFee: number;
  isActive: boolean;
  requiresShippingPrepayment: boolean;
}

interface NewGovernorate {
  code: string;
  nameEn: string;
  nameAr: string;
  shippingFee: string;
}

type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

const emptyGovernorate: NewGovernorate = {
  code: '',
  nameEn: '',
  nameAr: '',
  shippingFee: '',
};

function createCode(name: string) {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function ShippingClient({ governorates: initialGovs }: { governorates: Governorate[] }) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const [governorates, setGovernorates] = useState(initialGovs);
  const governoratesRef = useRef(initialGovs);
  const savedSnapshot = useRef(JSON.stringify(initialGovs));
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [newGovernorate, setNewGovernorate] = useState(emptyGovernorate);
  const [isAdding, setIsAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const saveChanges = useCallback(async (snapshot = governoratesRef.current): Promise<boolean> => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const snapshotValue = JSON.stringify(snapshot);
    if (snapshotValue === savedSnapshot.current) {
      setSaveStatus('saved');
      return true;
    }

    setSaveStatus('saving');
    const request = saveQueue.current.catch(() => undefined).then(async () => {
      if (snapshotValue === savedSnapshot.current) return;
      const response = await fetch('/api/admin/shipping', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          governorates: snapshot.map(({ id, shippingFee, isActive, requiresShippingPrepayment }) => ({
            id,
            shippingFee,
            isActive,
            requiresShippingPrepayment,
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save shipping changes.');
      savedSnapshot.current = snapshotValue;
    });
    saveQueue.current = request;

    try {
      await request;
      setSaveStatus(JSON.stringify(governoratesRef.current) === snapshotValue ? 'saved' : 'unsaved');
      router.refresh();
      return true;
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not save shipping changes.');
      setSaveStatus('error');
      return false;
    }
  }, [router]);

  useEffect(() => {
    const snapshot = JSON.stringify(governorates);
    if (snapshot === savedSnapshot.current) {
      setSaveStatus((status) => status === 'error' ? status : 'saved');
      return;
    }

    setSaveStatus('unsaved');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveChanges(governorates);
    }, 700);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [governorates, saveChanges]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  function updateGovernorate(id: string, update: Partial<Governorate>) {
    const next = governoratesRef.current.map((governorate) => (
      governorate.id === id ? { ...governorate, ...update } : governorate
    ));
    governoratesRef.current = next;
    setGovernorates(next);
    setErrorMessage('');
  }

  async function handleAddGovernorate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    setIsAdding(true);
    try {
      if (!await saveChanges()) throw new Error('Save your current changes before adding a governorate.');
      const response = await fetch('/api/admin/shipping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newGovernorate,
          shippingFee: Number(newGovernorate.shippingFee),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not add the governorate.');

      const next = [...governoratesRef.current, result.governorate as Governorate];
      governoratesRef.current = next;
      savedSnapshot.current = JSON.stringify(next);
      setGovernorates(next);
      setNewGovernorate(emptyGovernorate);
      setSaveStatus('saved');
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not add the governorate.');
    } finally {
      setIsAdding(false);
    }
  }

  async function handleRemoveGovernorate(governorate: Governorate) {
    const confirmed = await confirm({
      title: `Remove ${governorate.nameEn}?`,
      message: `Permanently remove ${governorate.nameEn} from active shipping destinations?\nExisting orders will retain their saved delivery details.`,
      confirmText: 'Remove Destination',
      cancelText: 'Cancel',
      type: 'danger',
    });
    if (!confirmed) return;
    setErrorMessage('');
    setRemovingId(governorate.id);
    try {
      if (!await saveChanges()) throw new Error('Save your current changes before removing a governorate.');
      const response = await fetch(`/api/admin/shipping?id=${encodeURIComponent(governorate.id)}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not remove the governorate.');

      const next = governoratesRef.current.filter((item) => item.id !== governorate.id);
      governoratesRef.current = next;
      savedSnapshot.current = JSON.stringify(next);
      setGovernorates(next);
      setSaveStatus('saved');
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not remove the governorate.');
    } finally {
      setRemovingId(null);
    }
  }

  const prepaymentCount = governorates.filter((governorate) => governorate.requiresShippingPrepayment).length;

  const statusText = {
    saved: 'All changes saved',
    saving: 'Saving changes…',
    unsaved: 'Changes will save automatically',
    error: 'Changes could not be saved',
  }[saveStatus];

  return (
    <div className="shipping-settings-page">
      <header className="shipping-page-heading">
        <div>
          <span className="shipping-eyebrow"><Truck size={14} /> DELIVERY SETTINGS</span>
          <h1 className="font-serif">Shipping & governorates</h1>
          <p>Manage delivery areas and fees. Delivery time is fixed at 5–7 days for every area.</p>
        </div>
        <span className="shipping-area-count">{governorates.length}<small>areas</small></span>
      </header>

      <section className="shipping-save-panel" aria-live="polite">
        <div className={`shipping-save-status is-${saveStatus}`}>
          {saveStatus === 'saving' ? <LoaderCircle size={17} className="shipping-save-spinner" /> : saveStatus === 'error' ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}
          <span>{statusText}</span>
          {saveStatus === 'unsaved' && <Clock3 size={14} />}
        </div>
        <button type="button" className="shipping-save-button" onClick={() => void saveChanges()} disabled={saveStatus === 'saving'}>
          <Save size={16} />
          Save changes
        </button>
      </section>

      {errorMessage && (
        <div className="shipping-error" role="alert">
          <AlertCircle size={17} />
          <span>{errorMessage}</span>
          {saveStatus === 'error' && <button type="button" onClick={() => void saveChanges()}>Try again</button>}
        </div>
      )}

      <section className="shipping-governorates-section">
        <div className="shipping-section-heading">
          <div>
            <h2>Delivery areas</h2>
            <p>Turn delivery on or off, update fees, or remove an area. All areas use the same delivery time.</p>
            <p className="shipping-prepay-hint">
              <Wallet size={14} aria-hidden="true" />
              <span>
                <strong>Fee upfront</strong> — when on, cash-on-delivery customers in that area must transfer the delivery fee and upload the receipt before they can place the order.
                {prepaymentCount > 0 && <> {prepaymentCount} {prepaymentCount === 1 ? 'area requires' : 'areas require'} it now.</>}
              </span>
            </p>
          </div>
        </div>
        <div className="shipping-table-wrap">
          <table className="shipping-table">
            <thead>
              <tr>
                <th scope="col">Governorate</th>
                <th scope="col">الاسم بالعربية</th>
                <th scope="col">Delivery time</th>
                <th scope="col">Fee · EGP</th>
                <th scope="col">Delivery</th>
                <th scope="col">Fee upfront</th>
                <th scope="col"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {governorates.map((governorate) => (
                <tr key={governorate.id} className={!governorate.isActive ? 'is-disabled' : ''}>
                  <td>
                    <strong>{governorate.nameEn}</strong>
                  </td>
                  <td lang="ar" dir="rtl">{governorate.nameAr}</td>
                  <td><strong className="shipping-fixed-estimate">{DELIVERY_TIME_EN}<small lang="ar" dir="rtl">{DELIVERY_TIME_AR}</small></strong></td>
                  <td>
                    <label className="shipping-fee-field">
                      <input
                        aria-label={`${governorate.nameEn} shipping fee in EGP`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={governorate.shippingFee}
                        onChange={(event) => updateGovernorate(governorate.id, { shippingFee: Number(event.target.value) })}
                      />
                      <span>EGP</span>
                    </label>
                  </td>
                  <td>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={governorate.isActive}
                      aria-label={`${governorate.nameEn} delivery ${governorate.isActive ? 'on' : 'off'}`}
                      onClick={() => updateGovernorate(governorate.id, { isActive: !governorate.isActive })}
                      className={`shipping-toggle ${governorate.isActive ? 'is-on' : ''}`}
                    >
                      <span className="shipping-toggle-thumb" />
                      <span className="shipping-toggle-label">{governorate.isActive ? 'On' : 'Off'}</span>
                    </button>
                  </td>
                  <td>
                    <div className="shipping-prepay-cell">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={governorate.requiresShippingPrepayment}
                        aria-label={`${governorate.nameEn} delivery fee upfront ${governorate.requiresShippingPrepayment ? 'on' : 'off'}`}
                        onClick={() => updateGovernorate(governorate.id, { requiresShippingPrepayment: !governorate.requiresShippingPrepayment })}
                        className={`shipping-toggle ${governorate.requiresShippingPrepayment ? 'is-on' : ''}`}
                      >
                        <span className="shipping-toggle-thumb" />
                        <span className="shipping-toggle-label">{governorate.requiresShippingPrepayment ? 'On' : 'Off'}</span>
                      </button>
                      {governorate.requiresShippingPrepayment && (
                        <small>{governorate.shippingFee > 0 ? 'Receipt required for COD' : 'Free delivery: nothing to collect'}</small>
                      )}
                    </div>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="shipping-remove-button"
                      aria-label={`Remove ${governorate.nameEn}`}
                      disabled={removingId === governorate.id}
                      onClick={() => void handleRemoveGovernorate(governorate)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
              {governorates.length === 0 && (
                <tr><td colSpan={7} className="shipping-empty-row">No shipping areas yet. Add one below to enable delivery.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="shipping-add-section">
        <div className="shipping-section-heading">
          <div>
            <span className="shipping-eyebrow">EXPAND YOUR DELIVERY REACH</span>
            <h2>Add a governorate</h2>
            <p>New areas are added with delivery enabled. You can turn delivery off at any time.</p>
          </div>
        </div>
        <form className="shipping-add-form" onSubmit={handleAddGovernorate}>
          <label>
            <span>Governorate name</span>
            <input required minLength={2} maxLength={100} value={newGovernorate.nameEn} onChange={(event) => setNewGovernorate((current) => ({ ...current, nameEn: event.target.value, code: createCode(event.target.value) }))} placeholder="e.g. New Cairo" />
          </label>
          <label>
            <span>الاسم بالعربية</span>
            <input required minLength={2} maxLength={100} lang="ar" dir="rtl" value={newGovernorate.nameAr} onChange={(event) => setNewGovernorate((current) => ({ ...current, nameAr: event.target.value }))} placeholder="مثال: القاهرة الجديدة" />
          </label>
          <label>
            <span>Delivery fee · EGP</span>
            <input required type="number" min="0" max="100000" step="0.01" value={newGovernorate.shippingFee} onChange={(event) => setNewGovernorate((current) => ({ ...current, shippingFee: event.target.value }))} placeholder="65" />
          </label>
          <button type="submit" className="shipping-add-button" disabled={isAdding}>
            {isAdding ? <LoaderCircle size={16} className="shipping-save-spinner" /> : <Plus size={17} />}
            {isAdding ? 'Adding area…' : 'Add governorate'}
          </button>
        </form>
      </section>
    </div>
  );
}
