// Service Worker: App-Shell offline, Daten & Audio gecacht.
const VERSION = 'oefenen-v1';
const SHELL = [
  './', 'index.html', 'manifest.json', 'css/style.css',
  'js/app.js', 'js/storage.js', 'js/supabase-sync.js', 'js/audio.js', 'js/srs.js', 'js/planner.js', 'js/exercises.js',
  'data/vocab.json', 'data/scenarios.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-512-maskable.png',
];
const CDN_HOSTS = ['esm.sh', 'cdn.jsdelivr.net', 'unpkg.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await Promise.all(SHELL.map(u => c.add(u).catch(() => {})));  // fehlende Dateien blockieren die Installation nicht
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function staleWhileRevalidate(req, cacheName = VERSION) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
  const net = fetch(req).then(res => {
    if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  if (hit) { net.catch(() => {}); return hit; }
  const res = await net;
  if (res) return res;
  if (req.mode === 'navigate') return (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
  return Response.error();
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) return;   // API nie cachen
  if (url.origin === location.origin) {
    // Audio-Clips: Cache-first (groß, ändern sich selten); manifest.json aktuell halten
    if (url.pathname.includes('/audio/') && !url.pathname.endsWith('manifest.json')) { e.respondWith(cacheFirst(req)); return; }
    e.respondWith(staleWhileRevalidate(req));
    return;
  }
  if (CDN_HOSTS.includes(url.hostname)) e.respondWith(staleWhileRevalidate(req, VERSION + '-cdn'));
});
