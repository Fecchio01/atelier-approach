/* global self, URL */
/*
 * Only for notices. It has no `fetch` handler and keeps nothing: every page and every piece of data
 * comes from the server, so it can never show something old, or of another account. It does not know
 * who is signed in and writes nothing; turning notices on or off is done by the pages.
 */

// Nothing is cached, so a new version may take over at once.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let notice = {};
  try { notice = event.data.json(); } catch { /* A notice that cannot be read is still shown. */ }
  // Every push must show something: iOS withdraws the permission of a site that stays silent.
  event.waitUntil(self.registration.showNotification(notice.title || 'Arvello Approach', {
    body: notice.body || 'Há novidades.',
    tag: notice.tag,
    icon: '/icons/arvello-approach-192.png',
    data: { url: notice.url || '/' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  // Only this site.
  const target = url.origin === self.location.origin ? url.href : `${self.location.origin}/`;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // The proposal a customer opens is not the system.
    const open = windows.find((window) => {
      const at = new URL(window.url);
      return at.origin === self.location.origin && !at.pathname.startsWith('/p/');
    });
    if (open) {
      try {
        const page = await open.navigate(target);
        if (page) return page.focus();
      } catch { /* A window this worker does not control: open another. */ }
    }
    return self.clients.openWindow(target);
  })());
});
