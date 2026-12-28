// Hace que la app funcione sin conexión y reciba actualizaciones completas (nunca a medias).
// VERSION y FILES los escribe herramientas/preparar-version.mjs: no los edites a mano.
const VERSION = '2026-12-28-658d1cf';
const FILES = ["content/claude-prompts.json","content/config.json","content/flashcards.json","content/listening.json","content/readings.json","content/speaking.json","content/theory.json","content/writing.json","css/styles.css","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","index.html","js/content.js","js/dates.js","js/main.js","js/planner.js","js/prompts.js","js/speech.js","js/srs.js","js/store.js","js/ui.js","js/updates.js","js/version.js","js/views/checkpoint.js","js/views/listening.js","js/views/plan.js","js/views/reading.js","js/views/settings.js","js/views/speaking.js","js/views/theory.js","js/views/vocab.js","js/views/writing.js","js/widgets.js","manifest.webmanifest"];
const PREFIX = 'english-lab-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (e) => {
  // 'reload' evita que se cuelen copias antiguas de la caché del navegador.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))));
});
self.addEventListener('message', (e) => { if (e.data === 'actualizar') self.skipWaiting(); });

/** Los JSON de contenido se piden primero a la red, para ver al momento lo que edites. */
async function freshContent(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(String(res.status));
    await cache.put(request, res.clone());
    return res;
  } catch { return (await cache.match(request)) || Response.error(); }
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  if (url.pathname.includes('/content/')) e.respondWith(freshContent(e.request));
  else {
    const key = e.request.mode === 'navigate' ? 'index.html' : e.request;
    e.respondWith(caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
  }
});
