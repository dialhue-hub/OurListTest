// Service worker: la app funciona sin conexión.
const PREFIX = 'ourlist:' + self.registration.scope + ':';
const VERSION = PREFIX + 'v4';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/styles.css',
  'js/app.js', 'js/config.js', 'js/store.js', 'js/templates.js', 'js/music.js', 'js/places.js', 'js/linkparse.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'icons/test-192.png', 'icons/test-512.png', 'icons/test-apple.png'
];
const CDN = ['unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'mzstatic.com', 'tile.openstreetmap.org'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  const cdn = CDN.some(h => url.hostname === h || url.hostname.endsWith('.' + h));
  if (!sameOrigin && !cdn) return; // APIs (iTunes, Odesli, Nominatim, Drive...) siempre a la red

  // Stale-while-revalidate
  e.respondWith(
    caches.open(VERSION).then(async cache => {
      const hit = await cache.match(req, { ignoreSearch: sameOrigin });
      const net = fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
