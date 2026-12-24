/* סגולות — service worker: network-first (always fresh when online) + offline fallback */
const CACHE = 'segulot-v3';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.add('./')).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first: fetch the latest, cache it, fall back to cache only when offline.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Navigations (the HTML document) bypass the HTTP cache so a fresh deploy shows
  // up immediately; hashed assets keep the normal network-first-then-cache path.
  const fetchReq = req.mode === 'navigate' ? new Request(req, { cache: 'no-store' }) : req;
  e.respondWith(
    fetch(fetchReq)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' && isPlainPage(req.url) ? offlinePage() : caches.match('./'))))
  );
});

/* (item 199) The site's plain pages (scripts/pages/pages.ts) stand under deeper addresses, where the app's own page, whose links are
   relative, opens blank. So one that was never opened here says, offline, what happened, and leads to the app, which works without a
   network. Every other address falls back to the app, as before. */
const PLAIN_PAGES = /^(?:t|tehillim|parasha|shabbat|all)(?:\/|$)/;
const isPlainPage = (url) => {
  const root = new URL(self.registration.scope).pathname, path = new URL(url).pathname;
  return path.startsWith(root) && PLAIN_PAGES.test(path.slice(root.length));
};
const offlinePage = () => new Response(`<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>אין עכשיו אינטרנט</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-content:center;padding:24px;text-align:center;background:#FCFAF4;color:#1C1B18;font:1.25rem/1.6 Rubik,'Segoe UI',Arial,sans-serif}h1{font-size:1.7rem;margin:0}
a{display:inline-block;margin-top:12px;padding:15px 30px;border-radius:16px;background:#C0A064;color:#1b1a16;font-weight:700;text-decoration:none}@media(prefers-color-scheme:dark){body{background:#1A1916;color:#ECE8DE}}</style></head>
<body><h1>אין עכשיו אינטרנט</h1><p>הדף הזה עוד לא נפתח במכשיר הזה. התפילות והתהילים נמצאים באפליקציה, גם בלי אינטרנט.</p><p><a href="${self.registration.scope}">לפתיחת האפליקציה</a></p></body></html>`,
{ status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus();
      return self.clients.openWindow('./');
    })
  );
});
