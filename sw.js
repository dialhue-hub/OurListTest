// Service worker: la app funciona sin conexión.
// Archivos de la app: RED PRIMERO (siempre la versión más nueva si hay internet) y caché como respaldo sin conexión.
// Recursos externos (fuentes, portadas, mosaicos del mapa): caché primero y se refrescan en segundo plano.
const PREFIX = 'ourlist:' + self.registration.scope + ':';
const VERSION = PREFIX + 'v7';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/styles.css',
  'js/app.js', 'js/config.js', 'js/store.js', 'js/templates.js', 'js/music.js', 'js/places.js', 'js/linkparse.js', 'js/rank.js', 'js/sync.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'icons/test-192.png', 'icons/test-512.png', 'icons/test-apple.png'
];
const CDN = ['fonts.googleapis.com', 'fonts.gstatic.com', 'mzstatic.com', 'tile.openstreetmap.org'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION)
      .then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const fresh = fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }));
    const res = await Promise.race([fresh, new Promise((_, rej) => setTimeout(() => rej(new Error('lento')), 4000))]);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await cache.match('index.html'));
    if (hit) return hit;
    return new Response('Sin conexión', { status: 503 });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const net = fetch(req).then(res => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) return e.respondWith(networkFirst(req));
  const cdn = CDN.some(h => url.hostname === h || url.hostname.endsWith('.' + h));
  if (cdn) return e.respondWith(cacheFirst(req));
  // APIs (iTunes, Nominatim, Google, Cloudflare...) siempre a la red
});
