'use client';

import { useEffect, useState } from 'react';
import Link from '@/components/ui/IntentLink';
import { useStorePathname } from '@/lib/use-store-pathname';
import { ArrowUpRight, Phone } from 'lucide-react';
import { useLocale } from '@/lib/locale-context';
import { InstagramIcon, FacebookIcon, TikTokIcon } from '@/components/ui/SocialIcons';
import { fetchPublicSettings, DEFAULT_PUBLIC_SETTINGS } from '@/lib/public-settings-client';
import { openConsentPreferences } from '@/lib/analytics/consent';
import { trackContact } from '@/lib/analytics/meta-events';

export function Footer() {
  const pathname = useStorePathname();
  const { t, isRtl } = useLocale();
  const [settings, setSettings] = useState(DEFAULT_PUBLIC_SETTINGS);
  useEffect(() => {
    let active = true;
    fetchPublicSettings().then((data) => {
      if (active && data) setSettings((prev) => ({ ...prev, ...data }));
    });
    return () => {
      active = false;
    };
  }, []);
  const digits = settings.social_whatsapp_number.replace(/[^0-9]/g, '');
  const whatsapp = `https://wa.me/${digits.startsWith('20') ? digits : digits.startsWith('0') ? `2${digits}` : `20${digits}`}`;
  const socials = [
    { name: 'Instagram', href: settings.social_instagram_url, enabled: settings.social_instagram_enabled, Icon: InstagramIcon },
    { name: 'Facebook', href: settings.social_facebook_url, enabled: settings.social_facebook_enabled, Icon: FacebookIcon },
    { name: 'TikTok', href: settings.social_tiktok_url, enabled: settings.social_tiktok_enabled, Icon: TikTokIcon },
  ];
  const visibleSocials = socials.filter(
    (social) => social.enabled !== 'false' && social.href.trim().length > 0
  );
  const mobileNavHidden = pathname.startsWith('/checkout')
    || pathname.startsWith('/admin')
    || pathname.startsWith('/order-confirmation');
  return (
    <footer className={`store-footer${mobileNavHidden ? ' store-footer--no-mobile-nav' : ''}`}>
      <div className="footer-topline"><span>{isRtl ? 'حقائب بتصاميم متنوعة.' : 'Good things are in the details.'}</span><span aria-hidden="true">✧</span><span>{isRtl ? 'تسوقي من أورلينا.' : 'Made for your kind of beautiful.'}</span></div>
      <div className="footer-grid">
        <div className="footer-brand">
          <Link href="/" className="footer-brand-title group inline-flex flex-col no-underline" dir="ltr" aria-label="ORLINA Home">
            <span className="font-serif text-3xl sm:text-4xl tracking-[0.24em] font-medium text-[#532735] group-hover:text-[#A56A78] transition-colors duration-300">
              ORLINA
            </span>
            <span className="text-[9px] tracking-[0.38em] uppercase text-[#A56A78] font-sans mt-1 font-semibold">
              Maison de Luxe · Cairo
            </span>
          </Link>
          <p>{isRtl ? 'حقائب نسائية بتصاميم وألوان مختلفة.' : 'A softer kind of statement. Beautiful bags for wherever life takes you.'}</p>
          {visibleSocials.length > 0 && (
            <div className="footer-socials">
              {visibleSocials.map(({ name, href, Icon }) => (
                <a key={name} href={href} target="_blank" rel="noopener noreferrer" aria-label={name}>
                  <Icon className="w-4 h-4" />
                </a>
              ))}
            </div>
          )}
        </div>
        <div className="footer-links"><h3>{isRtl ? 'اكتشفي' : 'Explore'}</h3><Link href="/shop">{isRtl ? 'كل الحقائب' : 'The collection'}</Link><Link href="/shop?filter=new">{t.nav.newArrivals}</Link><Link href="/shop?sort=best_selling">{t.nav.bestSellers}</Link><Link href="/track">{t.nav.trackOrder}</Link></div>
        <div className="footer-links"><h3>{isRtl ? 'من أجلكِ' : 'Here for you'}</h3><Link href="/contact">{t.footer.clientCare}</Link><Link href="/shipping-policy">{t.footer.shippingPolicy}</Link><Link href="/returns">{t.footer.returnsPolicy}</Link><Link href="/privacy-policy">{t.footer.privacyPolicy}</Link><Link href="/terms">{t.footer.termsPolicy}</Link><button type="button" onClick={openConsentPreferences}>{isRtl ? 'تفضيلات ملفات تعريف الارتباط' : 'Cookie preferences'}</button></div>
        <div className="footer-links footer-contact"><h3>{isRtl ? 'تواصلي معنا' : 'A little conversation'}</h3><p>{isRtl ? 'إذا كان لديك سؤال، تواصلي معنا.' : 'A question, a little styling advice, or just hello.'}</p><a href={`tel:${settings.concierge_phone}`} onClick={() => trackContact('phone')}><Phone size={13} /><span dir="ltr">{settings.concierge_phone}</span></a>{settings.social_whatsapp_enabled !== 'false' && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="footer-chat" onClick={() => trackContact('whatsapp')}>{isRtl ? 'راسلينا على واتساب' : 'Let’s talk on WhatsApp'}<ArrowUpRight size={16} /></a>}</div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} ORLINA. {isRtl ? 'جميع الحقوق محفوظة.' : 'All rights reserved.'}</span><span>{isRtl ? 'القاهرة، مصر' : 'With love, from Cairo'}</span></div>
    </footer>
  );
}
