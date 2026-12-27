// Le foto delle tue carte: JPEG nel database del telefono, intera e miniatura.
import * as store from './store.js';
import { makeCanvas } from './vision.js';

const urls = new Map(); // solo miniature, le più recenti
const jpeg = (c, q) => new Promise((ok, no) => c.toBlob((b) => (b ? b.arrayBuffer().then(ok, no) : no(new Error('foto non creata'))), 'image/jpeg', q));

export async function save(id, card) {
  const t = makeCanvas(240, 335), g = t.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(card, 0, 0, 240, 335);
  const rec = { id, full: await jpeg(card, 0.88), thumb: await jpeg(t, 0.8) };
  t.width = 0;
  await store.put('photos', rec);
  forget(id);
}
export async function remove(id) { if (id) { forget(id); await store.del('photos', id); } }
function forget(id) { const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } }

const blobUrl = (buf) => URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
async function thumbUrl(id) {
  if (urls.has(id)) return urls.get(id);
  const rec = await store.get('photos', id);
  if (!rec) return '';
  if (urls.has(id)) return urls.get(id);
  const u = blobUrl(rec.thumb);
  urls.set(id, u);
  if (urls.size > 400) forget(urls.keys().next().value);
  return u;
}

// Riporta la foto su un canvas, per l'analisi in coda.
export async function canvas(id) {
  const rec = await store.get('photos', id);
  if (!rec) return null;
  const u = blobUrl(rec.full), im = new Image();
  try {
    im.src = u;
    await im.decode();
    const c = makeCanvas(im.naturalWidth, im.naturalHeight);
    c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0);
    return c;
  } finally { URL.revokeObjectURL(u); }
}

// Riempie da sé ogni <img data-photo> quando entra nello schermo.
const seen = new IntersectionObserver((es) => es.forEach(async (e) => {
  if (!e.isIntersecting) return;
  const i = e.target;
  seen.unobserve(i);
  if (i.dataset.full) {
    const rec = await store.get('photos', i.dataset.photo);
    if (rec) { const u = blobUrl(rec.full); i.onload = i.onerror = () => URL.revokeObjectURL(u); i.src = u; }
  } else { const u = await thumbUrl(i.dataset.photo); if (u) i.src = u; }
}), { rootMargin: '300px' });
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.querySelectorAll) {
  if (n.matches('img[data-photo]')) seen.observe(n);
  n.querySelectorAll('img[data-photo]').forEach((i) => seen.observe(i));
} }).observe(document.body, { childList: true, subtree: true });
