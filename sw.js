/* Dune Weaver Studio offline cache.
   Pages: network first, so updates show up; cached copy when offline.
   Icons and fonts: cache first. */
const CACHE='dws-v2-2026-12-29';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icons/logo.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== location.origin && !fonts) return;
  if (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    e.respondWith(quick(fetch(req), req, CACHE).then(res => {
      const copy = res.clone();
      if (res.ok) caches.open(CACHE).then(c => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});

// Weak signal: if the network has not answered in 2.5 s, open the saved copy now
// and let the network finish in the background so the next launch has the update.
const QUICK_MS = 2500;
let slowAt = 0; // when the network last fell behind; files right after it come from the saved copy too
function quick(p, req, name) {
  if (new URL(req.url).origin !== self.location.origin) return p;
  const saved = () => caches.match(req, { ignoreSearch: true })
    .then(m => m || (req.mode === 'navigate' ? caches.match('index.html') : null));
  return new Promise((ok, no) => {
    let done = false;
    const use = m => { if (m && !done) { done = true; slowAt = Date.now(); ok(m); } };
    const t = setTimeout(() => saved().then(use), Date.now() - slowAt < 15000 ? 0 : QUICK_MS);
    p.then(r => { clearTimeout(t); if (!done) { done = true; ok(r); } else if (r && r.ok) caches.open(name).then(c => c.put(req, r)); },
      err => { clearTimeout(t); if (!done) { done = true; no(err); } });
  });
}
