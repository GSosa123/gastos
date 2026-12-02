/* Caché: la 2.ª apertura carga al instante desde el teléfono y se actualiza sola en segundo plano. */
var C = 'gastos-v1';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== C; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /[?&]nc=/.test(u.search) || r.cache === 'no-store') return;
  e.respondWith(caches.open(C).then(function (c) {
    return c.match(r).then(function (hit) {
      var red = fetch(r).then(function (res) { if (res && res.ok) c.put(r, res.clone()); return res; }).catch(function () { return hit; });
      return hit || red;
    });
  }));
});
