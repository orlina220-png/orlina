'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { AdminSidebar } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { ConfirmDialogProvider } from '@/components/ui/LuxuryConfirmModal';

export function AdminShell({ authenticated, children }: { authenticated: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const isLogin = pathname === '/admin/login';
  const showNavigation = authenticated && !isLogin;

  function closeMenu() { setMenuOpen(false); menuButton.current?.focus(); }

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sidebar.current?.querySelector<HTMLButtonElement>('button')?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus(); }
      if (event.key === 'Tab') {
        const elements = sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
        if (!elements?.length) return;
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    function onResize() { if (window.innerWidth >= 1024) setMenuOpen(false); }
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [menuOpen]);

  return (
    <ConfirmDialogProvider>
      <div className={`admin-workspace ${isLogin ? 'admin-login-workspace' : ''}`} dir="ltr" lang="en">
        {showNavigation && <>
          {menuOpen && <button className="admin-menu-backdrop" aria-label="Close navigation" onClick={closeMenu} tabIndex={-1} />}
          <AdminSidebar open={menuOpen} onClose={closeMenu} sidebarRef={sidebar} />
        </>}
        <div className={`admin-content ${showNavigation ? 'has-admin-navigation' : ''}`}>
          {showNavigation && <AdminHeader menuOpen={menuOpen} onOpenMenu={() => setMenuOpen(true)} menuButtonRef={menuButton} />}
          <main id="admin-main" className={isLogin ? 'admin-login-main' : 'admin-main'}>{children}</main>
          {showNavigation && <footer className="admin-workspace-footer"><span>ORLINO · THE BOUTIQUE WORKSPACE</span><span>Good things are in the details.</span></footer>}
        </div>
      </div>
    </ConfirmDialogProvider>
  );
}
