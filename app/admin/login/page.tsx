'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from '@/components/ui/IntentLink';
import { Lock, UserRound, ShieldAlert, ArrowRight, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { startNavigationProgress } from '@/lib/navigation-progress';

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      startNavigationProgress('/admin');
      router.push('/admin');
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials');
      setIsLoading(false);
    }
  };

  return (
    <div className="admin-login">
      <div className="admin-login-editorial">
        <Image src="/brand/poetry-in-details-v2.webp" alt="Burgundy handbag on softly draped rose silk" fill sizes="(max-width: 767px) 0px, 52vw" priority className="object-cover" />
        <div className="admin-login-editorial-wash" />
        <Link href="/" className="brand-logo-link admin-login-desktop-logo" aria-label="Orlina home"><BrandLogo /></Link>
        <div className="admin-login-editorial-copy"><span className="eyebrow">BEHIND THE BEAUTIFUL</span><h2>Your boutique.<br /><em>In good hands.</em></h2><p>A little care in every detail.</p></div>
        <span className="admin-login-caption">ORLINO — THE BOUTIQUE WORKSPACE</span>
      </div>
      <div className="admin-login-form-panel"><Link href="/" className="admin-login-back"><ArrowLeft size={14} />Back to the boutique</Link><div className="admin-login-form-card space-y-6">
        
        <div className="admin-login-heading">
          <Link href="/" className="brand-logo-link admin-login-mobile-brand" aria-label="Orlina home"><BrandLogo /></Link>
          <span className="eyebrow">YOUR BOUTIQUE, BEAUTIFULLY IN HAND</span>
          <div>
            <h1>
              Welcome back.
            </h1>
            <p>
              A fresh chapter starts with a little sign in.
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="admin-username" className="admin-field-label">
              Username
            </label>
            <div className="relative">
              <UserRound className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="admin-username"
                autoComplete="username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="orlinaadmin"
                className="admin-login-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="admin-password" className="admin-field-label">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="admin-password"
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                type={passwordVisible ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="admin-login-input admin-login-password-input"
              />
              <button
                type="button"
                aria-controls="admin-password"
                aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                onClick={() => setPasswordVisible((visible) => !visible)}
                className="admin-login-password-toggle"
              >
                {passwordVisible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="admin-login-submit"
          >
            {isLoading ? (
              <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
            ) : (
              <><span>Enter your workspace</span><ArrowRight size={16} strokeWidth={1.4} /></>
            )}
          </button>
        </form>

        <p className="admin-login-footnote"><Lock size={11} />Private access for the Orlino team.</p>
      </div><span className="admin-login-signature">Good things are in the details.</span></div>
    </div>
  );
}
