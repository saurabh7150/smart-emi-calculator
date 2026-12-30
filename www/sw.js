/* Works offline after the first visit: fresh copy when online, saved copy when not. */
const CACHE = 'smart-emi-v2';
const FILES = ['./', 'index.html', 'privacy.html', 'css/app.css', 'js/app.js', 'js/engine.js', 'js/config.js', 'js/i18n.js', 'js/format.js', 'js/charts.js', 'fonts/outfit.woff2', 'fonts/outfit-ext.woff2', 'fonts/mukta-latin-400.woff2', 'fonts/mukta-latin-600.woff2', 'fonts/mukta-devanagari-400.woff2', 'fonts/mukta-devanagari-600.woff2', 'icons/logo-white.png', 'icons/icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('smart-emi-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
