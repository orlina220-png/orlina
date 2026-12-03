import React from 'react';
import type { Metadata } from 'next';
import { FileText } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Terms & Conditions',
  description: 'ORLINO luxury e-commerce terms and conditions of purchase.',
};

export default function TermsPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-20 font-sans">
      <div className="bg-[#FFFFFF] p-8 sm:p-12 rounded-sm border border-[#E9D9DE] shadow-boutique space-y-8">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-[#A56A78] block mb-1">
            Legal Terms
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#532735]">
            Terms & Conditions of Sale
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Operating under Egyptian Commercial Law · Cairo, Egypt
          </p>
        </div>

        <div className="space-y-6 text-sm text-gray-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#532735] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#A56A78]" />
              <span>1. Order Quotations & Prices</span>
            </h2>
            <p>
              All prices shown on the storefront are in Egyptian Pounds (EGP). Order calculations, shipping charges, and deposit requirements are determined authoritatively by our server engine upon checkout submission.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#532735] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#A56A78]" />
              <span>2. Payment Proof Verification</span>
            </h2>
            <p>
              For orders placed using InstaPay or Mobile Wallet, the submission of a payment screenshot does not constitute a verified payment until our administrative concierge validates receipt in our official merchant accounts. Orders with unverified or fraudulent proof may be cancelled without prior notice.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-serif text-xl font-bold text-[#532735] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#A56A78]" />
              <span>3. Commercial Invoices</span>
            </h2>
            <p>
              Invoices generated through this website serve as commercial delivery receipts and order acknowledgments.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
