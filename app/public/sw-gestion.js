// FíoGal gestión: copia en caché de la aplicación para abrirla sin cobertura. La red manda; la caché solo responde si falla.
const CACHE = 'fiogal-gestion-4'
const propio = (u) => new URL(u, self.location).origin === self.location.origin
// La página se guarda sin parámetros: así siempre queda una sola copia, la última.
const clave = (req) => (req.mode === 'navigate' ? new URL(req.url).pathname : req)
const guardado = (req) => caches.open(CACHE).then((c) => c.match(clave(req), { ignoreVary: true }))
const guardar = (req, r) => { if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(clave(req), copia)) } return r }
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((ks) => Promise.all(ks.filter((k) => k.startsWith('fiogal-gestion-') && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())))
self.addEventListener('message', (e) => e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(e.data.filter(propio).map((u) => c.add(u))))))
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || !propio(req.url)) return
  const red = () => fetch(req).then((r) => guardar(req, r))
  // El modelo y el motor (decenas de MB) no cambian: primero la caché.
  if (req.url.includes('/modelos/')) return e.respondWith(guardado(req).then((c) => c || red()))
  e.respondWith(red().catch(() => guardado(req).then((r) => r || Response.error())))
})
