const CACHE = 'khazna-v24';
const SHELL = [
  './',
  './index.html',
  './css/style.css',
  './js/config.js',
  './js/demo.js',
  './js/app.js',
  './manifest.json',
  './assets/logo.svg',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Never cache API or storage traffic.
  if (url.hostname.includes('supabase')) return;
  if (e.request.method !== 'GET') return;
  const cacheable = (url.origin === location.origin || url.hostname.includes('gstatic') || url.hostname.includes('googleapis') || url.hostname.includes('jsdelivr'));
  if (url.origin === location.origin) {
    // App files: network-first so new deploys show up immediately; cache is the offline fallback.
    e.respondWith(
      fetch(e.request).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      }).catch(() => caches.match(e.request))
    );
    return;
  }
  // CDN assets: cache-first.
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const fresh = fetch(e.request).then((res) => {
        if (res && res.ok && cacheable) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      }).catch(() => hit);
      return hit || fresh;
    })
  );
});
