const V = 'godpack-1.11.0', IMG = 'godpack-img';
const SHELL = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'data/catalog.json', 'data/art.bin', 'data/extra.json', 'data/pokedex.json', 'data/classi.json', 'icons/icon-180.png',
  ...['app', 'art', 'catalog', 'chart', 'classi', 'dati', 'dettagli', 'github', 'icons', 'inbox', 'match', 'media', 'multi', 'ocr', 'photos', 'pile', 'prices', 'recog', 'scan', 'scheda', 'sound', 'spread', 'store', 'sync', 'testo', 'trust', 'version', 'vision'].map((f) => `js/${f}.js`), 'vendor/tesseract.esm.min.js'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(V)
  .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const old = (await caches.keys()).filter((k) => k !== V && k !== IMG);
  await Promise.all(old.map((k) => caches.delete(k)));
  await self.clients.claim();
  // Fino alla 1.3 l'app non aveva un pulsante per aggiornarsi: la riapre da qui sulla versione nuova.
  if (old.some((k) => /^godpack-1\.[0-3]\./.test(k))) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));

async function cacheFirst(req, name, max) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  // I file del sito si salvano per tutta la durata della versione: mai da una copia del browser rimasta indietro.
  const res = await fetch(max ? req : new Request(req.url, { cache: 'no-cache' }));
  if (res.ok) {
    await c.put(req, res.clone()).catch(() => {});
    if (max) { const ks = await c.keys(); if (ks.length > max) await Promise.all(ks.slice(0, ks.length - max).map((k) => c.delete(k))); }
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.search === '?fresh') return;
  if (u.origin === location.origin) e.respondWith(cacheFirst(e.request, V));
  else if (u.host === 'assets.tcgdex.net') e.respondWith(cacheFirst(e.request, IMG, 1500));
});
