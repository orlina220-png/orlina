'use client';

import { useAnimatedDisclosure } from '@/components/ui/useAnimatedDisclosure';
import { useCallback, useState, useEffect, useRef, type RefObject } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from '@/components/ui/IntentLink';
import { Bell, LogOut, Menu, ChevronRight, ArrowUpRight, House } from 'lucide-react';
import { AdminPushSetup } from './AdminPushSetup';
import { startNavigationProgress } from '@/lib/navigation-progress';

interface NotificationItem { id: string; type: string; titleEn: string; messageEn: string; orderId?: string | null; isRead: boolean; createdAt: string; }

const SECTION_NAMES: Record<string, string> = { offers: 'Offers & promotions', categories: 'Categories', returns: 'Returns & exchanges', orders: 'Orders & invoices', products: 'Product collection', inventory: 'Inventory', shipping: 'Shipping', payments: 'Payments & proofs', contact: 'Customer messages', content: 'Content & campaigns', notifications: 'Notifications', exports: 'Exports', customers: 'Orders & invoices', whatsapp: 'WhatsApp' };

export function AdminHeader({ onOpenMenu, menuOpen, menuButtonRef }: { onOpenMenu: () => void; menuOpen: boolean; menuButtonRef: RefObject<HTMLButtonElement | null> }) {
  const router = useRouter();
  const pathname = usePathname();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const { open: showBellDropdown, present: bellPresent, setOpen: setShowBellDropdown } = useAnimatedDisclosure();
  const [error, setError] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const bellContainer = useRef<HTMLDivElement>(null);
  const bellButton = useRef<HTMLButtonElement>(null);
  const latestNotification = useRef<string | null | undefined>(undefined);
  const section = SECTION_NAMES[pathname.split('/')[2]] || 'Overview';

  const notificationRequest = useRef<AbortController | null>(null);
  const summaryPending = useRef(false);
  const fetchNotifications = useCallback(async (summary = false) => {
    if (notificationRequest.current) {
      if (summary || !summaryPending.current) return;
      notificationRequest.current.abort();
    }
    summaryPending.current = summary;
    const controller = new AbortController();
    notificationRequest.current = controller;
    try {
      const response = await fetch('/api/admin/notifications' + (summary ? '?summary=1' : ''), { signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (summary) {
        latestNotification.current = data.latest ?? null;
        setUnreadCount(data.unreadCount ?? 0);
        return;
      }
      const items: NotificationItem[] = data.notifications || [];
      const seen = latestNotification.current;
      const seenIndex = seen ? items.findIndex(item => item.id === seen) : -1;
      const newItems = seenIndex < 0 ? items : items.slice(0, seenIndex);
      const orders = newItems.filter(item => item.type.startsWith('WHATSAPP_')).flatMap(item => item.orderId ?? []);
      latestNotification.current = items[0]?.id ?? null;
      if (seen !== undefined && orders.length) window.dispatchEvent(new CustomEvent('orlina-whatsapp-order-update', { detail: orders }));
      setNotifications(items);
      setUnreadCount(data.unreadCount || 0);
    } catch { /* Keep the last available notification state. */ }
    finally { if (notificationRequest.current === controller) notificationRequest.current = null; }
  }, []);

  useEffect(() => {
    const serviceWorker = navigator.serviceWorker;
    let pending: 'summary' | 'full' | null = 'summary';
    const flush = () => {
      if (document.hidden || !pending) return;
      void fetchNotifications(pending === 'summary');
      pending = null;
    };
    const onPush = (event: MessageEvent) => {
      if (event.data?.type !== 'orlina-admin-notification') return;
      pending = 'full';
      flush();
    };
    const initial = window.setTimeout(flush, 0);
    document.addEventListener('visibilitychange', flush);
    serviceWorker?.addEventListener('message', onPush);
    return () => {
      window.clearTimeout(initial);
      document.removeEventListener('visibilitychange', flush);
      notificationRequest.current?.abort();
      notificationRequest.current = null;
      serviceWorker?.removeEventListener('message', onPush);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    if (!showBellDropdown) return;
    function outsideClick(event: PointerEvent) { if (!bellContainer.current?.contains(event.target as Node)) setShowBellDropdown(false); }
    function onEscape(event: KeyboardEvent) { if (event.key === 'Escape') { setShowBellDropdown(false); bellButton.current?.focus(); } }
    document.addEventListener('pointerdown', outsideClick);
    document.addEventListener('keydown', onEscape);
    return () => { document.removeEventListener('pointerdown', outsideClick); document.removeEventListener('keydown', onEscape); };
  }, [showBellDropdown, setShowBellDropdown]);

  async function handleMarkAllRead() {
    setError('');
    try {
      const res = await fetch('/api/admin/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ markAll: true }) });
      if (!res.ok) throw new Error('Please try again. Alerts could not be updated.');
      setUnreadCount(0); setNotifications((prev) => prev.map((notification) => ({ ...notification, isRead: true })));
    } catch { setError('Please try again. Alerts could not be updated.'); }
  }
  async function handleLogout() {
    setIsLoggingOut(true); setError('');
    try {
      const res = await fetch('/api/admin/auth/logout', { method: 'POST' });
      if (!res.ok) throw new Error('Sign out failed.');
      startNavigationProgress('/admin/login'); router.push('/admin/login'); router.refresh();
    } catch { setError('Could not sign out. Please try again.'); setIsLoggingOut(false); }
  }

  return <header className="admin-header"><div className="admin-header-leading"><button ref={menuButtonRef} onClick={onOpenMenu} className="admin-menu-trigger" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="admin-navigation"><Menu size={21} strokeWidth={1.4} /></button><div className="admin-breadcrumb"><Link href="/admin">Workspace</Link><ChevronRight size={12} strokeWidth={1.3} /><span>{section}</span></div></div><div className="admin-header-actions"><Link href="/" className="admin-storefront-link" aria-label="Go to storefront home"><House size={15} strokeWidth={1.7} /><span>Storefront</span></Link><Link href="/admin/products/new" className="admin-quick-add">Add a product<ArrowUpRight size={14} /></Link><div className="admin-notification-container" ref={bellContainer}><button ref={bellButton} onClick={() => { if (!showBellDropdown) void fetchNotifications(); setShowBellDropdown((open) => !open); }} className="admin-icon-button" aria-label={`Notifications, ${unreadCount} unread`} aria-expanded={showBellDropdown} aria-controls="admin-notifications"><Bell size={19} strokeWidth={1.4} />{unreadCount > 0 && <span className="admin-notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>{bellPresent && <div id="admin-notifications" className="admin-notifications dropdown-surface" data-state={showBellDropdown ? 'open' : 'closed'} inert={!showBellDropdown} aria-hidden={!showBellDropdown || undefined}><div className="admin-notifications-heading"><h2>Notifications</h2>{unreadCount > 0 && <button onClick={handleMarkAllRead}>Mark all read</button>}</div><AdminPushSetup /><div className="admin-notifications-list">{notifications.length === 0 ? <p className="admin-no-alerts">You’re all caught up.</p> : notifications.map((notification) => <div className={`admin-notification ${notification.isRead ? '' : 'is-unread'}`} key={notification.id}><strong>{notification.titleEn}</strong><p>{notification.messageEn}</p>{notification.orderId && <Link href={`/admin/orders/${notification.orderId}`} onClick={() => setShowBellDropdown(false)}>View order <ArrowUpRight size={12} /></Link>}</div>)}</div><p className="admin-all-alerts">Your latest boutique updates</p></div>}</div><span className="admin-header-divider" /><button onClick={handleLogout} disabled={isLoggingOut} className="admin-sign-out" aria-label="Sign out"><LogOut size={16} strokeWidth={1.4} /><span>{isLoggingOut ? 'Signing out…' : 'Sign out'}</span></button></div>{error && <p className="admin-header-error" role="alert">{error}</p>}</header>;
}
