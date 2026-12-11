'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Ban, ShieldAlert } from 'lucide-react';
import Link from '@/components/ui/IntentLink';
import { BlockCustomerModal, type BlockSubjectContext } from './BlockCustomerModal';
import { formatDateTime, scopeLabel, useAdminTimeZone } from './shared';

export interface OrderRestrictionSummary {
  id: string;
  scope: string;
  expiresAt: string | null;
}

/** Block Customer entry point on the order details page, plus a badge when already restricted. */
export function OrderRestrictionBar({ subject, active }: { subject: BlockSubjectContext; active: OrderRestrictionSummary[] }) {
  const router = useRouter();
  const timeZone = useAdminTimeZone();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  return (
    <div className="mx-auto mb-4 flex max-w-7xl flex-col gap-3 rounded-[22px] border border-[#EFE2E6] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3 text-[12.5px]">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${active.length ? 'bg-rose-50 text-rose-700' : 'bg-[#F4E9EC] text-[#532735]'}`}>
          <ShieldAlert size={17} strokeWidth={1.7} aria-hidden="true" />
        </span>
        <div>
          {active.length ? (
            <>
              <p className="font-semibold text-rose-800">This customer is restricted</p>
              <p className="text-[#7A6670]">
                {active.map((restriction) => `${scopeLabel(restriction.scope)} · ${restriction.expiresAt ? `until ${formatDateTime(restriction.expiresAt, timeZone)}` : 'permanent'}`).join(' — ')}
                {' · '}<Link href="/admin/blacklist" className="font-semibold text-[#532735] underline-offset-2 hover:underline">Manage</Link>
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-[#532735]">Trust & safety</p>
              <p className="text-[#7A6670]">Block this customer from ordering again, or from the whole boutique. This order is not changed.</p>
            </>
          )}
          {toast && <p role="status" className="mt-1 font-semibold text-emerald-700">{toast}</p>}
        </div>
      </div>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-4 py-2.5 text-[12px] font-bold text-rose-800 transition hover:bg-rose-100">
        <Ban size={15} aria-hidden="true" /> {active.length ? 'Add restriction' : 'Block customer'}
      </button>
      {open && (
        <BlockCustomerModal
          open
          subject={subject}
          onClose={() => setOpen(false)}
          onSaved={(message) => { setOpen(false); setToast(message); router.refresh(); }}
        />
      )}
    </div>
  );
}
