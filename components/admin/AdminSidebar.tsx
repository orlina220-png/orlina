'use client';

import type { RefObject } from 'react';
import { useSyncExternalStore } from 'react';
import Link from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import { Tags, LayoutDashboard, ShoppingBag, Package, FolderOpen, Truck, CreditCard, Sliders, RefreshCw, ExternalLink, X, ArrowUpRight, ShieldCheck, MessageSquare, UserX } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

const NAV_GROUPS = [
  { label: 'Your boutique', items: [
    { label: 'Overview', href: '/admin', icon: LayoutDashboard },
    { label: 'Orders & invoices', href: '/admin/orders', icon: ShoppingBag },
    { label: 'Product collection', href: '/admin/products', icon: Package },
    { label: 'Offers & promotions', href: '/admin/offers', icon: Tags },
    { label: 'Categories', href: '/admin/categories', icon: FolderOpen },
    { label: 'Customer messages', href: '/admin/contact', icon: MessageSquare },
    { label: 'WhatsApp', href: '/admin/whatsapp', icon: MessageSquare },
    { label: 'Customer blacklist', href: '/admin/blacklist', icon: UserX },
  ] },
  { label: 'Behind the details', items: [
    { label: 'Shipping', href: '/admin/shipping', icon: Truck },
    { label: 'Shipping policy text', href: '/admin/shipping-policy', icon: Truck },
    { label: 'Payment settings', href: '/admin/payments', icon: CreditCard },
    { label: 'Content & campaigns', href: '/admin/content', icon: Sliders },
    { label: 'Returns & exchanges', href: '/admin/returns', icon: RefreshCw },
    { label: 'Login & security', href: '/admin/settings', icon: ShieldCheck },
  ] },
];

const subscribeToPathname = () => () => {};

export function AdminSidebar({ open, onClose, sidebarRef }: { open: boolean; onClose: () => void; sidebarRef: RefObject<HTMLElement | null> }) {
  const pathname = usePathname();
  const activePathname = useSyncExternalStore(subscribeToPathname, () => pathname, () => null);
  return <aside id="admin-navigation" ref={sidebarRef} className={`admin-sidebar ${open ? 'is-open' : ''}`} role={open ? 'dialog' : undefined} aria-modal={open ? true : undefined} aria-label="Boutique navigation">
    <div className="admin-sidebar-brand"><button onClick={onClose} aria-label="Close navigation" className="admin-sidebar-close"><X size={20} /></button><Link href="/admin" onClick={onClose} className="brand-logo-link admin-sidebar-logo" dir="ltr" aria-label="Orlina dashboard"><BrandLogo /></Link><span className="admin-brand-caption">THE BOUTIQUE WORKSPACE</span></div>
    <nav aria-label="Administration" className="admin-sidebar-nav">{NAV_GROUPS.map((group) => <div className="admin-nav-group" key={group.label}><p>{group.label}</p>{group.items.map(({ href, label, icon: Icon }) => {
      const active = activePathname !== null && (activePathname === href || (href !== '/admin' && activePathname.startsWith(`${href}/`)));
      return <Link key={href} href={href} onClick={onClose} className={`admin-nav-link ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined}><Icon size={17} strokeWidth={1.4} /><span>{label}</span>{active && <span className="admin-active-mark" aria-hidden="true" />}</Link>;
    })}</div>)}</nav>
    <div className="admin-sidebar-footer"><div className="admin-sidebar-note"><span aria-hidden="true">✧</span><p>Considered details.<br /><em>A beautifully run boutique.</em></p></div><Link href="/" target="_blank" rel="noopener noreferrer" className="admin-store-link"><ExternalLink size={15} strokeWidth={1.3} /><span>Visit the storefront</span><ArrowUpRight size={14} /></Link></div>
  </aside>;
}
