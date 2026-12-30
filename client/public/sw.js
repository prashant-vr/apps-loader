// Network-only / Instant-Live Service Worker (NOT local-first)
// Ensures installed PWA always receives live changes immediately.

const SW_VERSION = 'apps-loader-live-v1';

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Offline - Apps Loader</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; display: grid; place-items: center; min-height: 100vh; padding: 1.5rem; text-align: center; }
    .card { max-width: 24rem; background: #1e293b; border: 1px solid #334155; border-radius: 1rem; padding: 2rem; }
    h1 { margin: 0 0 0.5rem; font-size: 1.25rem; }
    p { margin: 0 0 1.25rem; font-size: 0.9rem; color: #94a3b8; }
    button { background: #4f46e5; color: #fff; border: 0; border-radius: 0.5rem; padding: 0.65rem 1.25rem; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>You're offline</h1>
    <p>Apps Loader stays live directly from your server. Check your connection and retry.</p>
    <button onclick="location.reload()">Retry</button>
  </div>
</body>
</html>`;

self.addEventListener('install', () => {
  // Activate immediately without waiting for existing tabs to close
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Purge any old caches and take immediate control of all clients
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache API calls, hosted apps, manifest, or SW itself
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/sites/') ||
    url.pathname === '/sw.js' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    return;
  }

  // Always fetch fresh HTML from the server (zero stale app shell)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(
        () => new Response(OFFLINE_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      )
    );
    return;
  }

  // Pass everything else straight through to the network
  event.respondWith(fetch(request));
});

// Keep version constant referenced for easy invalidation bumps
void SW_VERSION;
