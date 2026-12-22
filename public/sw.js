// Service worker: makes the app installable and opens instantly.
// Only this app's own files are cached. Spotify API calls, the Spotify player
// script and album art always go straight to the network.
const CACHE = 'broskify-v3';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/keepalive.wav', '/favicon.ico?v=seal', '/icons/favicon-64.png?v=seal', '/icons/icon-192.png', '/logo.png', '/watermark.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Pages: network first so updates show up, cached copy when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  // Built files have content hashes in their names, so cache-first is safe.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          // A missing file is answered with the page itself: keeping that would break the app for good.
          if (res.ok && !(res.headers.get('Content-Type') ?? '').includes('text/html')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
