'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';

const actions = { RESEND: 'Resend WhatsApp confirmation', REMINDER: 'Send reminder', CONFIRM: 'Manual confirm', CANCEL: 'Manual cancel' };
type Action = keyof typeof actions;

export function WhatsAppOrderActions({ id, updatedAt, resendUnavailable, canRemind, canConfirm, canCancel, chat }: {
  id: string; updatedAt: string; resendUnavailable: string; canRemind?: boolean; canConfirm?: boolean; canCancel?: boolean; chat?: string;
}) {
  const [working, setWorking] = useState<Action | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const router = useRouter();
  const { confirm } = useConfirm();
  const unavailableId = useId();
  const canRun = { RESEND: !resendUnavailable, REMINDER: canRemind, CONFIRM: canConfirm, CANCEL: canCancel };

  async function run(action: Action) {
    if (action === 'CANCEL' && !(await confirm({ title: 'Cancel this order?',
      message: 'Reserved items will return to inventory. Any transfer will be flagged for refund review.', confirmText: 'Cancel order', cancelText: 'Keep order' }))) return;
    setWorking(action);
    setStatus('');
    setError('');
    try {
      const response = await fetch(`/api/admin/orders/${id}/whatsapp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, expectedUpdatedAt: updatedAt }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The action failed.');
      setStatus(result.queued ? 'WhatsApp message queued. Check the delivery timeline for its status.' : result.refundReview ? 'Order cancelled. Transfer flagged for refund review.' : 'Order updated.');
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The action failed.');
    } finally {
      setWorking(null);
    }
  }

  return <>
    <div className="whatsapp-actions">
      {(Object.keys(actions) as Action[]).filter(action => canRun[action] !== undefined).map(action => <button type="button" className={action === 'RESEND' ? 'whatsapp-secondary whatsapp-resend' : 'whatsapp-secondary'} key={action}
        disabled={Boolean(working) || !canRun[action]}
        aria-describedby={action === 'RESEND' && resendUnavailable ? unavailableId : undefined}
        onClick={() => void run(action)}>{action === working ? 'Working…' : actions[action]}</button>)}
      {chat && <a className="whatsapp-secondary" href={`https://wa.me/${chat}`} target="_blank" rel="noopener noreferrer">Open WhatsApp chat</a>}
    </div>
    {resendUnavailable && <p id={unavailableId} className="whatsapp-feedback">{resendUnavailable}</p>}
    {status && <p role="status" className="whatsapp-feedback">{status}</p>}
    {error && <p role="alert" className="whatsapp-feedback whatsapp-error">{error}</p>}
  </>;
}
