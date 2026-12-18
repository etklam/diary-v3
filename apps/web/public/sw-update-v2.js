// Browser-only synthetic silent-update fixture for PWA E2E testing.
const CACHE_VERSION = 'diary-static-v2'

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_VERSION).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})
