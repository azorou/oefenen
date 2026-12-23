// Service Worker: App-Shell offline, Daten & Audio gecacht.
// Kennung muss zu js/appid.js passen. Nur Caches mit diesem Präfix werden angefasst (andere Projekte auf derselben Domain bleiben unberührt).
const APP_ID = 'oefenen-nl-k7q2m9';
const BUILD = '3';   // bei jedem Deploy erhöhen → löst den Update-Hinweis aus
const VERSION = APP_ID + '-v' + BUILD;
const SHELL = [
  './', 'index.html', 'manifest.json', 'css/style.css',
  'js/app.js', 'js/appid.js', 'js/storage.js', 'js/merge.js', 'js/supabase-sync.js', 'js/vendor-supabase.js', 'js/audio.js', 'js/srs.js',
  'js/planner.js', 'js/exercises.js', 'js/course.js', 'js/stats.js',
  'data/vocab.json', 'data/scenarios.json', 'data/course.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-512-maskable.png',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));  // fehlende Dateien blockieren die Installation nicht
    // kein skipWaiting hier: die Seite zeigt "Neue Version" und schickt SKIP_WAITING auf Klick
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(APP_ID + '-v') && k !== VERSION) await caches.delete(k);   // Audio-Cache (…-audio) bleibt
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
  const cache = await caches.open(APP_ID + '-audio');
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) cache.put(req, res.clone());
  return res;
}

self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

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
});
