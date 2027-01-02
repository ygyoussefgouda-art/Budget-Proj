// Minimal service worker: makes the app installable and opens instantly.
// API calls always go to the network (your data is never cached here).
// The build (web/vite.config.ts) replaces the cache name with one per build and fills in the
// built files, so a new version starts a fresh cache and old files are deleted when it takes over.
const CACHE = 'sb-shell-dev';
const PRECACHE_ASSETS = [];
const SHELL_FILES = ['/manifest.webmanifest', '/icon.svg', '/theme-init.js'];
/** How long a page may keep someone waiting before the saved app opens instead (weak signal). */
const PATIENCE_MS = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(['/', ...SHELL_FILES, ...PRECACHE_ASSETS])),
  );
});

// A new version waits until the user taps Reload in the app (no silent switch mid-use).
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Hashed build assets never change: cache first.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(e.request).then(
        (hit) =>
          hit ||
          fetch(e.request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(e.request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // The small files the page needs before it can draw: this build's own copies.
  if (SHELL_FILES.includes(url.pathname)) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(url.pathname)).then((hit) => hit || fetch(e.request)));
    return;
  }

  if (e.request.mode === 'navigate') e.respondWith(openPage(e.request));
});

/**
 * Pages: the network first. 6.2.0: the saved app opens when the server can't be reached, answers with an error (an update
 * restarts it for a few seconds) or takes too long. Only the copy stored at install is used: its files are all stored
 * with it, while a page saved along the way could name files this phone never finished loading.
 */
async function openPage(request) {
  const saved = await (await caches.open(CACHE)).match('/');
  const live = fetch(request);
  if (!saved) return live;
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, PATIENCE_MS); });
  try {
    const res = await Promise.race([live, late]);
    return res && res.status < 500 ? res : saved;
  } catch {
    return saved;
  } finally {
    clearTimeout(timer);
    live.catch(() => undefined); // it may still fail after the saved app opened
  }
}
