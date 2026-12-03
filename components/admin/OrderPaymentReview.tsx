'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CreditCard, ShieldCheck, UserRound, X } from 'lucide-react';
import type { EditorOrder } from '@/lib/order-editor';
import { formatEgp } from '@/lib/money';

export function OrderPaymentReview({ order, disabled }: { order: EditorOrder; disabled: boolean }) {
  const router = useRouter();
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const proof = order.payment?.proof;
  async function review(action: 'APPROVE' | 'REJECT') {
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/admin/orders/${order.id}/proof-review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, notes }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not review this payment.');
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not review this payment.'); setBusy(false); }
  }
  return <section className="order-edit-panel order-payment-panel">
    <header><div><h2><ShieldCheck size={21} /> {proof ? 'Payment proof review' : 'Payment details'}</h2><p>{order.paymentMethod} · {order.paymentStatus.replaceAll('_', ' ')}</p></div></header>
    <div className="order-payment-content">
      {proof ? <>
        <a className="order-proof-preview" href={`/api/proof/view/${proof.id}`} target="_blank" rel="noreferrer" aria-label="Open payment screenshot in a new tab">
          {/* Use the browser request so the admin session cookie reaches the protected proof route. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/proof/view/${proof.id}`} alt="Customer payment screenshot" />
          <span className="order-proof-open-hint">Open full image</span>
        </a>
        <div className="order-proof-actions">
          <div className="order-proof-claimed">
            <span>Claimed transfer</span>
            <strong>{formatEgp(order.payment!.amountClaimed)}</strong>
          </div>
          <dl className="order-proof-sender-details">
            <div className="rounded-xl border border-[#E9D9DE] bg-[#FCF7F8] p-3.5">
              <dt className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-[#80656D]">
                <UserRound size={14} className="text-[#A56A78]" />
                Sender&apos;s name
              </dt>
              <dd className="mt-1.5 break-words text-sm font-bold text-[#532735]">
                {order.payment!.transferFromName || 'Not provided for this order'}
              </dd>
            </div>
            <div className="rounded-xl border border-[#E9D9DE] bg-[#FCF7F8] p-3.5">
              <dt className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-[#80656D]">
                <CreditCard size={14} className="text-[#A56A78]" />
                Sending account / wallet
              </dt>
              <dd className="mt-1.5 break-all text-sm font-bold text-[#532735]" dir="ltr">
                {order.payment!.transferFromAccount || 'Not provided for this order'}
              </dd>
            </div>
          </dl>
          <p className="order-muted">{proof.originalFileName} · {(proof.fileSizeBytes / 1024).toFixed(1)} KB</p>
          {order.paymentStatus === 'PENDING_REVIEW' ? <fieldset disabled={disabled || busy}>
            {disabled && <p className="order-edit-notice">Save your order changes before reviewing the payment.</p>}
            <button type="button" className="workspace-primary" onClick={() => review('APPROVE')}><Check size={16} /> {busy ? 'Updating…' : 'Approve transfer'}</button>
            <label className="order-field">Review notes<input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Reason if rejecting the screenshot" /></label>
            <button type="button" className="order-danger-button" onClick={() => review('REJECT')}><X size={16} /> Reject screenshot</button>
          </fieldset> : <p className="order-edit-notice">{order.paymentStatus === 'PENDING' ? 'Transfer screenshot received. Order remains pending; no separate payment verification step is required.' : order.paymentStatus === 'VERIFIED' ? 'Payment verified' : order.paymentStatus === 'REJECTED' ? 'Payment rejected' : order.paymentStatus.replaceAll('_', ' ')}{order.payment?.reviewerName ? ` by ${order.payment.reviewerName}` : ''}.{order.payment?.reviewerNotes ? ` ${order.payment.reviewerNotes}` : ''}</p>}
          {error && <p role="alert" className="order-edit-error">{error}</p>}
        </div>
      </> : <p className="order-muted">{order.paymentMethod === 'COD' ? 'Cash on delivery. No prepayment is required.' : 'Transfer selected, but no screenshot is attached to this order.'}</p>}
    </div>
  </section>;
}
