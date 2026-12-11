import type { Metadata } from 'next';
import Image from 'next/image';
import Link from '@/components/ui/IntentLink';
import { MessageCircle, Phone, ShieldCheck } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { DEFAULT_PUBLIC_SETTINGS } from '@/lib/public-settings-client';
import { ACCESS_DENIED_MESSAGE } from '@/lib/restrictions/policy';
import styles from './access-denied.module.css';

export const metadata: Metadata = {
  title: 'Access restricted',
  robots: { index: false, follow: false },
};

// Rendered per request and sent with `private, no-store` (next.config.mjs): never shared.
export const dynamic = 'force-dynamic';

function internationalDigits(phone: string): string | null {
  let digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = `20${digits.slice(1)}`;
  return digits.length >= 8 ? digits : null;
}

async function supportContacts() {
  try {
    const rows = await prisma.siteSetting.findMany({
      where: { key: { in: ['social_whatsapp_number', 'social_whatsapp_enabled', 'concierge_phone'] } },
      select: { key: true, value: true },
    });
    const settings = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    return {
      whatsapp: settings.social_whatsapp_enabled === 'false' ? null : settings.social_whatsapp_number || DEFAULT_PUBLIC_SETTINGS.social_whatsapp_number,
      phone: settings.concierge_phone || DEFAULT_PUBLIC_SETTINGS.concierge_phone,
    };
  } catch {
    return { whatsapp: DEFAULT_PUBLIC_SETTINGS.social_whatsapp_number, phone: DEFAULT_PUBLIC_SETTINGS.concierge_phone };
  }
}

export default async function AccessDeniedPage() {
  const { whatsapp, phone } = await supportContacts();
  const whatsappDigits = whatsapp ? internationalDigits(whatsapp) : null;
  const phoneDigits = phone ? internationalDigits(phone) : null;
  const supportHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent('Hello ORLINA, I need help accessing the store.')}`
    : '/contact';

  return (
    <main className={styles.page} dir="ltr">
      <div className={styles.glow} aria-hidden="true" />
      <section className={styles.card} aria-labelledby="access-denied-title">
        <div className={styles.logo}>
          <Image src="/brand/orlina-logo.jpeg" alt="ORLINA" width={120} height={120} priority />
        </div>
        <div className={styles.seal} aria-hidden="true">
          <span className={styles.sealRing} />
          <ShieldCheck size={30} strokeWidth={1.3} />
        </div>
        <p className={styles.eyebrow}>ORLINA Store</p>
        <h1 id="access-denied-title" className={styles.title}>Access restricted</h1>
        <p className={styles.message}>{ACCESS_DENIED_MESSAGE}</p>
        <p className={styles.messageAr} dir="rtl" lang="ar">
          تم تقييد وصولك إلى أورلينا. إذا كنت تعتقد أن هذا خطأ، يرجى التواصل مع فريق خدمة العملاء.
        </p>
        <div className={styles.actions}>
          <a className={styles.primary} href={supportHref} {...(whatsappDigits && { target: '_blank', rel: 'noopener noreferrer' })}>
            <MessageCircle size={17} strokeWidth={1.6} aria-hidden="true" />
            <span>Contact Support</span>
          </a>
          {phoneDigits && (
            <a className={styles.secondary} href={`tel:+${phoneDigits}`}>
              <Phone size={16} strokeWidth={1.6} aria-hidden="true" />
              <span>Call us</span>
            </a>
          )}
        </div>
        <Link href="/contact" className={styles.textLink}>Send us a message instead</Link>
      </section>
    </main>
  );
}
