// Bump this version string whenever any cached file changes, so clients pick up the update.
const CACHE_NAME = 'korfbal-app-v23';

const ASSETS = [
  './',
  './index.html',
  './spelers.html',
  './share.js',
  './style.css',
  './app.js',
  './export.js',
  './xg.js',
  './charts.js',
  './vendor/xlsx.full.min.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

// Cache-first: serve instantly from cache, refresh the cache in the background when online.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Gepubliceerde spelersdata en externe verzoeken (GitHub API) altijd rechtstreeks via het netwerk,
  // anders blijft een oude versie of een oude sha uit de cache komen.
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/data/')) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
