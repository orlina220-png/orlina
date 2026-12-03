import { prisma } from '@/lib/prisma';
import { CheckoutForm, CheckoutPageDescription, CheckoutPageTitle, CheckoutSecureLabel } from '@/components/checkout/CheckoutForm';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { LockKeyhole } from 'lucide-react';
import type { Metadata } from 'next';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';

export const metadata: Metadata = {
  title: 'Complete Your Order',
  description: 'Complete your luxury ORLINA order. Cash on Delivery, InstaPay, and Mobile Wallet accepted across Egypt.',
};

export const dynamic = 'force-dynamic';

async function CheckoutPage() {
  const governorates = await prisma.shippingGovernorate.findMany({
    orderBy: { displayOrder: 'asc' },
  });

  const settingsRecords = await prisma.siteSetting.findMany({ where: { NOT: { key: { startsWith: 'promotion:' } } } });
  const settings = settingsRecords.reduce((acc, s) => {
    acc[s.key] = s.value;
    return acc;
  }, {} as Record<string, string>);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 md:py-16 lg:px-8">
      <div className="checkout-page-heading">
        <BrandLogo className="checkout-page-logo" priority />
        <div>
          <span className="checkout-page-eyebrow">
            ORLINA Egypt
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#532735]">
            <CheckoutPageTitle />
          </h1>
          <p className="checkout-page-description">
            <CheckoutPageDescription />
          </p>
        </div>
        <div className="checkout-secure-badge">
          <LockKeyhole size={15} aria-hidden="true" />
          <CheckoutSecureLabel />
        </div>
      </div>

      <CheckoutForm governorates={governorates} settings={settings} />
    </div>
  );
}

export default withDatabaseDiagnostics('store.checkout', CheckoutPage);
