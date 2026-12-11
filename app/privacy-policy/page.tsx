import React from 'react';
import type { Metadata } from 'next';
import { Lock, EyeOff, Shield, BarChart3 } from 'lucide-react';
import { ConsentPreferencesButton } from '@/components/analytics/ConsentPreferencesButton';
import { META_CONSENT_REQUIRED } from '@/lib/analytics/meta-config';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'ORLINO customer data protection and payment screenshot security policy.',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-20 font-sans">
      <div className="bg-[#FFFFFF] p-8 sm:p-12 rounded-sm border border-[#E9D9DE] shadow-boutique space-y-8">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-[#A56A78] block mb-1">
            Data Security & Privacy
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#532735]">
            Privacy & Confidentiality Policy
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Last revised: November 2026 · ORLINO Egypt
          </p>
        </div>

        <div className="space-y-6 text-sm text-gray-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#532735] flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#A56A78]" />
              <span>1. Private Storage of Payment Screenshots</span>
            </h2>
            <p>
              Your payment screenshots uploaded during InstaPay or Mobile Wallet checkout are stored in isolated, non-public storage with encrypted tokens. They are accessed exclusively by authorized ORLINO administrators for deposit verification and are never indexed by search engines or shared with third parties.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#532735] flex items-center gap-2">
              <EyeOff className="w-5 h-5 text-[#A56A78]" />
              <span>2. Customer Personal Information</span>
            </h2>
            <p>
              We collect your name, mobile phone number, and delivery address to fulfill orders and coordinate delivery. We never sell, lease, or monetize your contact information.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#532735] flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#A56A78]" />
              <span>3. Anti-Enumeration Protections</span>
            </h2>
            <p>
              Order tracking links use non-enumerable cryptographic tokens to prevent unauthorized individuals from guessing order IDs to view personal addresses or telephone numbers.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#532735] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#A56A78]" />
              <span>4. Advertising Measurement (Meta)</span>
            </h2>
            <p>
              We use the Meta Pixel and Meta Conversions API to measure our Facebook and Instagram ads and to show you relevant offers.{' '}
              {META_CONSENT_REQUIRED
                ? 'Advertising tracking starts after you accept advertising cookies.'
                : 'Advertising tracking starts when you visit the store. You can stop future tracking by declining advertising cookies in Cookie preferences.'}{' '}
              The store works the same if you decline.
            </p>
            <p>
              While advertising tracking is active, we share with Meta the pages and products you view, your searches, items you add to your bag, checkout steps, the name of the payment method you choose, and completed orders (products, quantities and order value in EGP). For orders and contact messages we also send your phone number, name, city and governorate in hashed (SHA-256) form, together with your browser&apos;s IP address and user agent, so Meta can match the activity to an ad.
            </p>
            <p>
              We never send payment screenshots, sender account or wallet numbers, street addresses, order-tracking links, or anything from our admin system.
            </p>
            <ConsentPreferencesButton
              label="Change your cookie preferences"
              className="inline-flex items-center rounded-full border border-[#532735] px-4 py-2 text-xs font-semibold text-[#532735] transition-colors hover:bg-[#FCF7F8]"
            />
          </section>
          <section className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#532735]">5. WhatsApp order confirmations</h2>
            <p>If you opt in at checkout, ORLINA uses the WhatsApp Business Platform to send your confirmation and any reminders for that order. The message includes your name, primary phone as the recipient, order reference, products, total, payment method and delivery address. ORLINA records your opt-in and response. Reply STOP to withdraw permission for open orders.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
