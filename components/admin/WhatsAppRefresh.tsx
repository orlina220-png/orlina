'use client';

import { useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';

export function WhatsAppRefresh({ orderId }: { orderId?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    function refresh(event: Event) {
      if (event instanceof CustomEvent && orderId && !event.detail.includes(orderId)) return;
      router.refresh();
    }
    window.addEventListener('focus', refresh);
    window.addEventListener('orlina-whatsapp-order-update', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('orlina-whatsapp-order-update', refresh);
    };
  }, [orderId, router]);

  return <button type="button" className="whatsapp-secondary" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
    <RefreshCw size={15} aria-hidden="true" /> {pending ? 'Refreshing…' : 'Refresh'}
  </button>;
}
