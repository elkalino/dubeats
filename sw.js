// Dubeats – Service Worker: hält die App-Dateien offline bereit.
// WICHTIG: Wenn du eine Datei der App änderst, erhöhe hier die Nummer.
const VERSION = '1.4.0';
const PREFIX = 'tonfalter-'; // interner Name, bitte nicht ändern
const CACHE = PREFIX + VERSION;

const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'ui.js', 'library.js', 'player.js', 'covers.js',
  'metadata.js', 'online.js', 'zip.js', 'catalog.js', 'db.js', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Nur eigene alte Caches löschen: Auf derselben Adresse können weitere Apps liegen.
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'aktualisieren') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    return hit || fetch(request);
  })());
});
