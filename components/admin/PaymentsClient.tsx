'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from '@/components/ui/IntentLink';
import { useRouter } from 'next/navigation';
import { formatEgp } from '@/lib/money';
import { Shield, CheckCircle2, CreditCard, Save } from 'lucide-react';
import { useConfirm } from '@/components/ui/LuxuryConfirmModal';

interface PaymentOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  primaryPhone: string;
  paymentMethod: string;
  finalTotal: number;
  requiredDeposit: number;
  verifiedDeposit: number;
  remainingDue: number;
  paymentStatus: string;
  createdAt: string;
  payment?: {
    id: string;
    amountClaimed: number;
    transferFromName?: string | null;
    transferFromAccount?: string | null;
    proof?: {
      id: string;
      originalFileName: string;
      fileSizeBytes: number;
    } | null;
  } | null;
}

interface PaymentsClientProps {
  orders: PaymentOrder[];
  settings: Record<string, string>;
}

export function PaymentsClient({ orders: initialOrders, settings: initialSettings }: PaymentsClientProps) {
  const router = useRouter();
  const { alert } = useConfirm();
  const [orders, setOrders] = useState<PaymentOrder[]>(initialOrders);
  const [instapayAccount, setInstapayAccount] = useState(initialSettings.instapay_account || 'orlina.boutique@instapay');
  const [instapayName, setInstapayName] = useState(initialSettings.instapay_name || 'ORLINA Luxury Store');
  const [instapayPaymentLink, setInstapayPaymentLink] = useState(initialSettings.instapay_payment_link || '');
  const [walletNumber, setWalletNumber] = useState(initialSettings.wallet_number || '01001234567');
  const [walletName, setWalletName] = useState(initialSettings.wallet_name || 'Vodafone Cash / ORLINA');
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const pendingOrders = orders.filter((o) => o.paymentStatus === 'PENDING_REVIEW');

  const handleQuickApprove = async (orderId: string) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/proof-review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'APPROVE' }),
      });
      if (!res.ok) throw new Error('Failed to approve');
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, paymentStatus: 'VERIFIED' } : o))
      );
      router.refresh();
    } catch (err: unknown) {
      await alert({
        title: 'Proof Verification',
        message: err instanceof Error ? err.message : 'Error approving proof',
        type: 'danger',
      });
    }
  };

  const handleSaveAccounts = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      const res = await fetch('/api/admin/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: {
            instapay_account: instapayAccount,
            instapay_name: instapayName,
            instapay_payment_link: instapayPaymentLink,
            wallet_number: walletNumber,
            wallet_name: walletName,
          },
        }),
      });
      if (!res.ok) throw new Error('Failed to save settings');
      await alert({
        title: 'Payment Settings',
        message: 'Payment receiver accounts updated successfully.',
        type: 'success',
      });
      router.refresh();
    } catch (err: unknown) {
      await alert({
        title: 'Settings Error',
        message: err instanceof Error ? err.message : 'Error updating settings',
        type: 'danger',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto font-sans pb-16">
      
      {/* Header */}
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-[#A56A78]">
          Financial Desk
        </span>
        <h1 className="font-serif text-3xl font-bold text-[#532735]">
          Transfer Payment Settings
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Manage InstaPay and wallet instructions. Every new order, including Cash on Delivery, requires a shipping transfer screenshot and remains pending without a separate payment verification step.
        </p>
      </div>

      {/* Account Settings Configuration */}
      <div className="bg-white p-6 rounded-lg border border-[#E9D9DE] shadow-boutique space-y-4">
        <div className="flex items-center gap-2 text-[#532735]">
          <CreditCard className="w-5 h-5 text-[#A56A78]" />
          <h2 className="font-serif text-base font-bold">
            Merchant Receiver Account Numbers
          </h2>
        </div>

        <form onSubmit={handleSaveAccounts} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold text-gray-700 mb-1">InstaPay Address (IPA)</label>
            <input
              type="text"
              value={instapayAccount}
              onChange={(e) => setInstapayAccount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E9D9DE] font-mono text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">InstaPay Receiver Name</label>
            <input
              type="text"
              value={instapayName}
              onChange={(e) => setInstapayName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E9D9DE] text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Official InstaPay Payment Link (Optional)</label>
            <input
              type="url"
              inputMode="url"
              value={instapayPaymentLink}
              onChange={(e) => setInstapayPaymentLink(e.target.value)}
              placeholder="https://ipn.eg/..."
              className="w-full px-3 py-2 rounded-xl border border-[#E9D9DE] font-mono text-xs"
            />
            <p className="mt-1 text-[10px] text-gray-500">Paste a payment link generated inside InstaPay; an IPA alone cannot prefill a transfer.</p>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Mobile Wallet Number</label>
            <input
              type="text"
              value={walletNumber}
              onChange={(e) => setWalletNumber(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E9D9DE] font-mono text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Mobile Wallet Receiver Name</label>
            <input
              type="text"
              value={walletName}
              onChange={(e) => setWalletName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E9D9DE] text-xs"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={isSavingSettings}
              className="w-full py-2.5 rounded-xl bg-[#532735] text-white font-semibold text-xs hover:bg-[#A56A78] hover:text-[#532735] transition-colors flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSavingSettings ? 'Saving...' : 'Save Accounts'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Pending Proofs Review Table */}
      <div className="bg-white rounded-lg border border-[#E9D9DE] shadow-boutique overflow-hidden space-y-4 p-6">
        <div className="flex items-center justify-between pb-2 border-b border-[#E9D9DE]">
          <h2 className="font-serif text-lg font-bold text-[#532735] flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#A56A78]" />
            <span>Existing Payment Proof Reviews ({pendingOrders.length})</span>
          </h2>
          <span className="text-xs text-amber-700 font-semibold">
            Only older orders with uploaded screenshots appear here
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#532735] text-white">
                <th className="py-3.5 px-4 uppercase font-semibold">Order #</th>
                <th className="py-3.5 px-4 uppercase font-semibold">Customer</th>
                <th className="py-3.5 px-4 uppercase font-semibold">Method</th>
                <th className="py-3.5 px-4 uppercase font-semibold">Required Deposit</th>
                <th className="py-3.5 px-4 uppercase font-semibold">Screenshot Preview</th>
                <th className="py-3.5 px-4 uppercase font-semibold text-right">Verification Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9D9DE]/60">
              {pendingOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-gray-500">
                    No existing payment screenshots are awaiting review.
                  </td>
                </tr>
              ) : (
                pendingOrders.map((o) => {
                  const proofId = o.payment?.proof?.id;
                  return (
                    <tr key={o.id} className="hover:bg-[#FCF7F8]/60 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#532735]">
                        <Link href={`/admin/orders/${o.id}`} className="hover:underline">
                          #{o.orderNumber}
                        </Link>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-gray-900">{o.customerName}</div>
                        <div className="text-[10px] text-gray-500 font-mono">{o.primaryPhone}</div>
                        <div className="mt-1 text-[10px] text-gray-600">
                          Transfer from: {o.payment?.transferFromName || 'Not provided'}
                        </div>
                        <div className="text-[10px] text-gray-600 font-mono" dir="ltr">
                          {o.payment?.transferFromAccount || 'Not provided'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-[#532735]">
                        {o.paymentMethod}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#A56A78]">
                        {formatEgp(o.requiredDeposit)}
                      </td>
                      <td className="py-3 px-4">
                        {proofId ? (
                          <div className="relative w-12 h-14 rounded-lg bg-black/5 overflow-hidden border border-[#E9D9DE]">
                            <Image
                              src={`/api/proof/view/${proofId}`}
                              alt="Proof"
                              fill
                              sizes="48px"
                              className="object-contain"
                            />
                          </div>
                        ) : (
                          <span className="text-gray-400 italic">No image file</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleQuickApprove(o.id)}
                            className="px-3 py-1.5 rounded-full bg-green-700 text-white font-bold text-[11px] hover:bg-green-800 transition-colors shadow-sm flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Verify Deposit</span>
                          </button>
                          <Link
                            href={`/admin/orders/${o.id}`}
                            className="px-3 py-1.5 rounded-full border border-gray-300 text-gray-700 text-[11px] font-semibold hover:bg-gray-100 transition-colors"
                          >
                            Inspect
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
