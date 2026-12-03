'use client';

import { useAnimatedDisclosure } from '@/components/ui/useAnimatedDisclosure';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from '@/components/ui/IntentLink';
import { useStorePathname } from '@/lib/use-store-pathname';
import { useLocale } from '@/lib/locale-context';
import { useCart } from '@/lib/cart-context';
import { Search, ShoppingBag, Menu, X, ArrowUpRight, House, ChevronDown } from 'lucide-react';
import type { CategoryItem } from '@/components/home/ShopByCategorySection';

export function Navbar({ onOpenSearch, categories }: { onOpenSearch: () => void; categories: CategoryItem[] }) {
  const { t, locale, toggleLocale, isRtl } = useLocale();
  const { toggleCart, totalCount } = useCart();
  const pathname = useStorePathname();
  const { open: mobileMenuOpen, present: mobileMenuPresent, setOpen: setMobileMenuOpen } = useAnimatedDisclosure();
  const isHome = pathname === '/';
  const [cartBouncing, setCartBouncing] = useState(false);

  const closeMobileMenu = () => {
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    const handleBounce = () => {
      setCartBouncing(true);
      const timer = window.setTimeout(() => setCartBouncing(false), 600);
      return () => window.clearTimeout(timer);
    };

    window.addEventListener('cart:item-added', handleBounce);
    return () => window.removeEventListener('cart:item-added', handleBounce);
  }, []);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [mobileMenuOpen, setMobileMenuOpen]);
  const links = [
    { href: '/shop', label: isRtl ? 'كل الحقائب' : 'The collection' },
    { href: '/shop?filter=new', label: t.nav.newArrivals },
    { href: '/contact', label: isRtl ? 'تواصل معنا' : 'Contact Us' },
  ];
  const mobileMenuBackdrop = mobileMenuPresent && typeof document !== 'undefined'
    ? createPortal(
        <button
          type="button"
          className="mobile-menu-backdrop"
          data-state={mobileMenuOpen ? 'open' : 'closed'}
          onClick={closeMobileMenu}
          aria-hidden="true"
          tabIndex={-1}
        />,
        document.body
      )
    : null;
  return (
    <>
    <header
      className={`store-header${mobileMenuPresent ? ' is-menu-open' : ''}`}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="announcement-bar" dir={isRtl ? 'rtl' : 'ltr'}>
        <span>{isRtl ? 'حقائب أورلينا الفاخرة' : 'Little details. A lasting impression.'}</span>
        <span className="announcement-divider" aria-hidden="true">✧</span>
        <span className="announcement-delivery">
          {isRtl ? 'توصيل لجميع المحافظات · المعاينة عند الاستلام' : 'Delivery across Egypt · Inspection on arrival'}
        </span>
      </div>
      <div className="nav-inner">
        <nav className="desktop-nav" aria-label={isRtl ? 'القائمة الرئيسية' : 'Main navigation'}>
          <Link href="/" className={`nav-home-link${isHome ? ' is-active' : ''}`} aria-current={isHome ? 'page' : undefined}><House size={15} strokeWidth={1.8} /><span>{t.nav.home}</span></Link>
          {links.map(({ href, label }) => <Link key={href} href={href} className="nav-link" aria-current={pathname === href ? 'page' : undefined}>{label}</Link>)}
          <Link href="/wishlist" className="nav-link" aria-current={pathname === '/wishlist' ? 'page' : undefined}>{isRtl ? 'المفضلة' : 'Wishlist'}</Link>
        </nav>
        <button className="nav-icon mobile-menu-toggle" onClick={() => setMobileMenuOpen((open) => !open)} aria-label={mobileMenuOpen ? (isRtl ? 'إغلاق القائمة' : 'Close navigation') : (isRtl ? 'فتح القائمة' : 'Open navigation')} aria-expanded={mobileMenuOpen} aria-controls="mobile-menu">{mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}</button>
        <Link href="/" className={`mobile-home-link${isHome ? ' is-active' : ''}`} aria-label={t.nav.home} aria-current={isHome ? 'page' : undefined}><House size={17} strokeWidth={1.8} /><span>{t.nav.home}</span></Link>
        <div className="nav-utilities">
          <button onClick={toggleLocale} className="language-toggle" aria-label={locale === 'en' ? 'Switch to Arabic' : 'Switch to English'}>{locale === 'en' ? 'عربي' : 'EN'}</button>
          <button onClick={onOpenSearch} className="nav-icon" aria-label={isRtl ? 'ابحثي في المنتجات' : 'Search catalog'}><Search size={19} strokeWidth={1.4} /></button>
          <button onClick={toggleCart} className={`nav-icon bag-trigger ${cartBouncing ? 'animate-cart-bounce' : ''}`} aria-label={isRtl ? `سلة التسوق، ${totalCount} منتجات` : `Shopping cart, ${totalCount} items`}><ShoppingBag size={19} strokeWidth={1.4} /><span className={`bag-count ${cartBouncing ? 'scale-110' : ''}`}>{totalCount}</span></button>
        </div>
      </div>
      {mobileMenuPresent && <nav id="mobile-menu" className="mobile-menu dropdown-surface" data-state={mobileMenuOpen ? 'open' : 'closed'} inert={!mobileMenuOpen} aria-hidden={!mobileMenuOpen || undefined} aria-label={isRtl ? 'قائمة الهاتف' : 'Mobile navigation'}>
        <Link href="/" onClick={closeMobileMenu} aria-current={pathname === '/' ? 'page' : undefined}>{t.nav.home}<ArrowUpRight size={20} /></Link>
        <details className="mobile-menu-collection">
          <summary>{isRtl ? 'المجموعة' : 'Collection'}<ChevronDown size={19} aria-hidden="true" /></summary>
          <div className="mobile-menu-collection-options">
            <Link href="/shop" onClick={closeMobileMenu}>{isRtl ? 'كل المنتجات' : 'All products'}<ArrowUpRight size={18} /></Link>
            {categories.map((category) => (
              <Link key={category.id} href={`/shop?category=${encodeURIComponent(category.slug)}`} onClick={closeMobileMenu}>
                <span dir="auto">{isRtl ? category.nameAr : category.nameEn}</span><ArrowUpRight size={18} />
              </Link>
            ))}
          </div>
        </details>
        {[links[1], links[2], { href: '/wishlist', label: isRtl ? 'المفضلة' : 'Wishlist' }, { href: '/track', label: t.nav.trackOrder }].map(({ href, label }) => (
          <Link key={href} href={href} onClick={closeMobileMenu} aria-current={pathname === href ? 'page' : undefined}>{label}<ArrowUpRight size={20} /></Link>
        ))}
        <p>{isRtl ? 'حقائب تناسب استخدامك اليومي.' : 'Beautifully yours. Every day.'}</p>
      </nav>}
    </header>
    {mobileMenuBackdrop}
    </>
  );
}
