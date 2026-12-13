/* Dera Shanwari Background Notification Service Worker */
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';

  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (event.notification.data && event.notification.data.orderId) {
            client.postMessage({
              type: 'NOTIFICATION_ORDER_CLICK',
              orderId: event.notification.data.orderId,
              mode: event.notification.data.mode || 'admin',
            });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = {title: 'Dera Shanwari Alert', body: event.data.text()};
  }
  const title = payload.title || 'Dera Shanwari New Order';
  const body = payload.body || 'Tap to view order details.';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './pwa-192x192.png',
      badge: './pwa-192x192.png',
      tag: payload.tag || 'dera-order-alert',
      renotify: true,
      requireInteraction: true,
      vibrate: [300, 120, 300, 120, 300],
      data: payload.data || {url: './'},
    }),
  );
});
