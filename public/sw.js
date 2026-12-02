// Controlled retirement of legacy 'fotos-natal-v1' Service Worker.
// Deletes only the legacy app cache, never intercepts network requests,
// and unregisters itself so HTML and real-time CRM availability stay fresh.
const LEGACY_CACHE_NAME = 'fotos-natal-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.delete(LEGACY_CACHE_NAME)
      .then(() => self.registration.unregister())
      .then(() => self.clients.claim())
  );
});
