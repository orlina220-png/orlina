'use client';

import { useState, type FormEvent } from 'react';
import { KeyRound, Save, ShieldCheck } from 'lucide-react';

export function AccountSettingsClient({ username: initialUsername }: { username: string }) {
  const [username, setUsername] = useState(initialUsername);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setError('');
    setIsSaving(true);

    try {
      const response = await fetch('/api/admin/auth/credentials', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, currentPassword, newPassword }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update account settings.');

      setUsername(result.username);
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Your account settings have been updated.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update account settings.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 font-sans">
      <header>
        <span className="text-xs font-semibold uppercase tracking-wider text-[#A56A78]">Account</span>
        <h1 className="font-serif text-3xl font-bold text-[#532735]">Login & security</h1>
        <p className="mt-1 text-sm text-gray-500">Update the username and password you use to access the admin workspace.</p>
      </header>

      <section className="rounded-lg border border-[#E9D9DE] bg-white p-5 shadow-sm sm:p-7">
        <div className="mb-6 flex items-start gap-3">
          <div className="rounded-full bg-[#FCF7F8] p-2 text-[#A56A78]"><ShieldCheck size={19} /></div>
          <div>
            <h2 className="font-semibold text-[#532735]">Administrator credentials</h2>
            <p className="mt-1 text-xs leading-5 text-gray-500">Confirm your current password to save any changes. Leave the new password blank to keep it unchanged.</p>
          </div>
        </div>

        {message && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</p>}
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="settings-username" className="admin-field-label">Username</label>
            <input id="settings-username" autoComplete="username" required minLength={3} maxLength={64} pattern="[A-Za-z0-9._-]+" value={username} onChange={(event) => setUsername(event.target.value)} className="admin-login-input !pl-4" />
            <p className="mt-1.5 text-xs text-gray-500">Use 3–64 letters, numbers, dots, underscores, or hyphens.</p>
          </div>

          <div>
            <label htmlFor="settings-current-password" className="admin-field-label">Current password</label>
            <input id="settings-current-password" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="admin-login-input !pl-4" />
          </div>

          <div>
            <label htmlFor="settings-new-password" className="admin-field-label">New password</label>
            <input id="settings-new-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="admin-login-input !pl-4" />
            <p className="mt-1.5 text-xs text-gray-500">Optional. If changed, use at least 8 characters.</p>
          </div>

          <button type="submit" disabled={isSaving} className="flex items-center gap-2 rounded-full bg-[#532735] px-6 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#A56A78] disabled:cursor-not-allowed disabled:opacity-60">
            {isSaving ? <KeyRound size={15} /> : <Save size={15} />}
            {isSaving ? 'Saving...' : 'Save account settings'}
          </button>
        </form>
      </section>
    </div>
  );
}
