self.addEventListener('push', event => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'ORLINA Admin', body: event.data.text() };
  }

  const show = self.registration.showNotification(payload.title || 'ORLINA Admin', {
    body: payload.body || 'A new order has arrived.',
    icon: '/brand/orlina-icon-192.png',
    badge: '/brand/orlina-icon-32.png',
    data: { url: payload.url || '/admin' },
  });
  const refresh = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    for (const client of clients) {
      if (new URL(client.url).pathname.startsWith('/admin')) client.postMessage({ type: 'orlina-admin-notification' });
    }
  });
  event.waitUntil(Promise.all([show, refresh]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data?.url;
  const requested = new URL(typeof path === 'string' ? path : '/admin', self.location.origin);
  const target = requested.origin === self.location.origin ? requested : new URL('/admin', self.location.origin);
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const existing = clients.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) {
      existing.navigate(target.href);
      return existing.focus();
    }
    return self.clients.openWindow(target.href);
  }));
});
