/* Minimal service worker for Web Push opt-in (Phase 3). */
self.addEventListener('push', (event) => {
  let title = 'GharManager';
  let body = 'You have a new notification';
  try {
    const data = event.data ? event.data.json() : null;
    if (data?.title) title = data.title;
    if (data?.body) body = data.body;
  } catch {
    /* ignore */
  }
  event.waitUntil(self.registration.showNotification(title, { body }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow('/notifications'));
});
