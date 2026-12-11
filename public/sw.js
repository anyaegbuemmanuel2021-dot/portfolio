/* AEI Portfolio service worker retirement.
 * Page navigation is intentionally not intercepted: the browser must request
 * current HTML directly from Render instead of receiving stale offline pages.
 */
'use strict';

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys().catch(() => []);
    await Promise.all(keys
      .filter(key => /^aei-pwa-v[0-9]+-(app|assets)$/.test(key))
      .map(key => caches.delete(key).catch(() => false)));
    await self.clients.claim();
    await self.registration.unregister();
  })());
});
