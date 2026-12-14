import { prisma } from '@/lib/prisma';
import { CheckoutForm, CheckoutPageDescription, CheckoutPageTitle, CheckoutSecureLabel } from '@/components/checkout/CheckoutForm';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { LockKeyhole } from 'lucide-react';
import type { Metadata } from 'next';
import { withDatabaseDiagnostics } from '@/lib/database-diagnostics';
import { parseWhatsAppSettings, WHATSAPP_SETTINGS_KEY } from '@/lib/whatsapp-settings';
import { CHECKOUT_SHIPPING_TAG, readPublicData } from '@/lib/public-cache';

export const metadata: Metadata = {
  title: 'Complete Your Order',
  description: 'Complete your luxury ORLINA order. Cash on Delivery, InstaPay, and Mobile Wallet accepted across Egypt.',
};

export const dynamic = 'force-dynamic';

async function CheckoutPage() {
  const [governorates, paymentSettings] = await Promise.all([
    readPublicData('checkout-active-governorates-v1', [CHECKOUT_SHIPPING_TAG], 300, () => prisma.shippingGovernorate.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
      select: {
        id: true, code: true, nameEn: true, nameAr: true, shippingFee: true,
        estimatedDaysEn: true, estimatedDaysAr: true, isActive: true, requiresShippingPrepayment: true,
      },
    })),
    prisma.siteSetting.findMany({
      where: { key: { in: ['instapay_account', 'instapay_name', 'instapay_payment_link', 'wallet_number', 'wallet_name', WHATSAPP_SETTINGS_KEY] } },
      select: { key: true, value: true },
    }),
  ]);
  const whatsAppEnabled = parseWhatsAppSettings(paymentSettings.find(setting => setting.key === WHATSAPP_SETTINGS_KEY)?.value).enabled;
  const settings = Object.fromEntries(paymentSettings.filter(setting => setting.key !== WHATSAPP_SETTINGS_KEY).map(({ key, value }) => [key, value]));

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

      <CheckoutForm governorates={governorates} settings={settings} whatsAppEnabled={whatsAppEnabled} />
    </div>
  );
}

export default withDatabaseDiagnostics('store.checkout', CheckoutPage);
