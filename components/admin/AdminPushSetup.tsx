'use client';

import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';

type PushState = 'checking' | 'enabled' | 'disabled' | 'unsupported' | 'working' | 'error';

function decodeVapidKey(value: string) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(window.atob(base64), character => character.charCodeAt(0));
}

async function responseError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return typeof body?.error === 'string' ? body.error : fallback;
}

export function AdminPushSetup() {
  const [state, setState] = useState<PushState>('checking');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      Promise.resolve().then(() => setState('unsupported'));
      return;
    }

    let active = true;
    void navigator.serviceWorker.register('/service-worker.js')
      .then(registration => registration.pushManager.getSubscription())
      .then(async subscription => {
        if (subscription) {
          const response = await fetch('/api/admin/push-subscriptions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(subscription.toJSON()),
          });
          if (!response.ok) throw new Error(await responseError(response, 'Could not verify this device subscription.'));
        }
        if (active) setState(subscription ? 'enabled' : 'disabled');
      })
      .catch(reason => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : 'Could not check notification settings.');
        setState('error');
      });

    return () => { active = false; };
  }, []);

  async function enable() {
    setState('working');
    setError('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error(permission === 'denied'
        ? 'Notifications are blocked in this browser. Allow them in your phone settings and try again.'
        : 'Allow notifications to receive new order alerts.');

      const configResponse = await fetch('/api/admin/push-subscriptions');
      if (!configResponse.ok) throw new Error(await responseError(configResponse, 'Push notifications are not configured.'));
      const { publicKey } = await configResponse.json() as { publicKey: string };
      const registration = await navigator.serviceWorker.register('/service-worker.js');
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(publicKey),
      });
      const saveResponse = await fetch('/api/admin/push-subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!saveResponse.ok) throw new Error(await responseError(saveResponse, 'Could not enable notifications on this phone.'));
      setState('enabled');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not enable notifications.');
      setState('error');
    }
  }

  async function disable() {
    setState('working');
    setError('');
    try {
      const registration = await navigator.serviceWorker.getRegistration('/service-worker.js');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const response = await fetch('/api/admin/push-subscriptions', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        if (!response.ok) throw new Error(await responseError(response, 'Could not disable notifications on this phone.'));
        await subscription.unsubscribe();
      }
      setState('disabled');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not disable notifications.');
      setState('error');
    }
  }

  return <section className="admin-push-setup" aria-label="Phone notifications">
    <div className="admin-push-copy">
      <BellRing size={16} aria-hidden="true" />
      <div>
        <strong>{state === 'enabled' ? 'Phone alerts are on' : 'New order alerts on your phone'}</strong>
        <p>{state === 'enabled' ? 'This phone will be notified even when the website is closed.' : 'Enable push alerts to get notified while the website is closed.'}</p>
        <small>On iPhone, add this website to your Home Screen and enable alerts from the installed app.</small>
      </div>
    </div>
    {state === 'unsupported'
      ? <p className="admin-push-hint">This browser does not support push alerts. On iPhone, add this website to your Home Screen and open it there.</p>
      : <button type="button" disabled={state === 'checking' || state === 'working'} onClick={state === 'enabled' ? disable : enable}>
        {state === 'checking' || state === 'working' ? 'Please wait…' : state === 'enabled' ? 'Turn off on this phone' : 'Enable on this phone'}
      </button>}
    {error && <p className="admin-push-error" role="alert">{error}</p>}
  </section>;
}
