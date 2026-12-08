const V = 'sygnal-v16';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'engine.js', 'coins.js', 'coins.json', 'stats.json', 'stats-x.json', 'manifest.webmanifest', 'icon-192.png', 'icon-64.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return; // dane rynkowe zawsze z sieci
  // aplikacja: najpierw sieć (świeże sygnały i stats.json), w razie braku internetu z pamięci
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(w => w[0] ? w[0].focus() : clients.openWindow('./#wallet'))); });
