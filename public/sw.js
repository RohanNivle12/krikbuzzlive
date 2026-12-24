const C = 'kb1', SHELL = ['/', '/app.js', '/extras.js', '/style.css'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); self.skipWaiting(); });
// Network first, falling back to the cached shell and scorecard when offline.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !(SHELL.includes(u.pathname) || u.pathname.endsWith('/scorecard'))) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request)));
});
