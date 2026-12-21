// shortcut: cache-first never refetches; bump CACHE_NAME on every deploy or phones keep the old app.
const CACHE_NAME = 'despensa-v6';

const PRECACHE_URLS = [
  './',
  './index.html',
  './app.js',
  './db.js',
  './reader.js',
  './names.js',
  './ai.js',
  './style.css',
  './app.webmanifest',
  './icon192.png',
  './icon512.png',
  './art0.svg',
  './art1.svg',
  './art2.svg',
  './qr.js',
  './tesseract.min.js',
  './worker.min.js',
  './core.js',
  './por.traineddata.gz',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(event.request, response.clone());
            }
            return response;
          })
          .catch(() => {
            if (event.request.mode === 'navigate') {
              return cache.match('./index.html');
            }
            return Response.error();
          });
      })
    )
  );
});
