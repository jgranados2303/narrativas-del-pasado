/* ==========================================================================
   service-worker.js
   Implements the offline-first principle from IT-007:
     ONLINE PARA ACTUALIZAR · OFFLINE PARA EXPERIMENTAR · ONLINE PARA SINCRONIZAR
   - App shell: cache-first (it rarely changes, and must always work offline).
   - content/manifest.json: network-first, falling back to cache — mirrors
     "check for a newer published release, but never block the experience".
   ========================================================================== */

const SHELL_CACHE = 'gba-app-shell-v2';
const RUNTIME_CACHE = 'gba-runtime-v2';

const SHELL_ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/db.js',
  'js/telemetry.js',
  'js/ar.js',
  'js/app.js',
  'content/manifest.json',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => ![SHELL_CACHE, RUNTIME_CACHE].includes(key) && key.startsWith('gba-') && !key.startsWith('gba-scene-assets'))
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // never intercept cross-origin (e.g. Google Fonts)

  if (url.pathname.endsWith('/content/manifest.json') || url.pathname.endsWith('content/manifest.json')) {
    event.respondWith(networkFirst(req));
    return;
  }

  event.respondWith(cacheFirst(req));
});

async function cacheFirst(req) {
  const cached = await caches.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    const cache = await caches.open(RUNTIME_CACHE);
    cache.put(req, res.clone());
    return res;
  } catch (e) {
    // SPA fallback: serve the shell for navigation requests when fully offline.
    if (req.mode === 'navigate') {
      const shellCache = await caches.open(SHELL_CACHE);
      return shellCache.match('index.html');
    }
    throw e;
  }
}

async function networkFirst(req) {
  try {
    const res = await fetch(req, { cache: 'no-store' });
    const cache = await caches.open(SHELL_CACHE);
    cache.put(req, res.clone());
    return res;
  } catch (e) {
    const cached = await caches.match(req);
    if (cached) return cached;
    throw e;
  }
}
