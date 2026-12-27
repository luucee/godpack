// Riconosce la carta dal disegno: confronta l'inquadratura con le impronte di tutto il catalogo, sul telefono.
// features() deve restare identica a quella di tools/build_art.py.
import { cards } from './catalog.js';

const GW = 72, GH = 100, CX = 9, CY = 10, BINS = 4, SW = GW / CX, SH = GH / CY, CELLS = CX * CY;
let db, loading;

export function load() {
  loading = loading || fetch(new URL('../data/art.bin', import.meta.url)).then(async (r) => {
    if (!r.ok) throw new Error('impronte non disponibili');
    const b = await r.arrayBuffer(), h = new DataView(b), n = h.getUint32(4, true), have = h.getUint32(8, true), dim = h.getUint32(12, true), out = h.getUint32(16, true);
    if (n !== cards.length) throw new Error('impronte di un altro catalogo');
    let at = 28;
    const row = new Uint16Array(b, at, n); at += n * 2 + ((n * 2) % 4 ? 2 : 0);
    const mean = new Float32Array(b, at, dim); at += dim * 4;
    const proj = Float32Array.from(new Int16Array(b, at, dim * out), (v) => v / h.getFloat32(24, true)); at += dim * out * 2;
    db = { n, have, dim, out, row, mean, proj, codes: new Int8Array(b, at, have * out), scale: h.getFloat32(20, true) };
    try { readRefs(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* si ricomincia senza */ }
  }).catch((e) => { loading = null; throw e; });
  return loading;
}
export const ready = () => !!db;
export const known = (i) => db.row[i] !== 65535 || own.has(i);
export const missing = () => (db ? db.n - db.have : 0);

/* ---- carte senza immagine nel catalogo: come riferimento valgono le tue foto confermate ---- */
const own = new Map(), KEY = 'refs'; // posizione in cards -> impronta
let refs = {};
const readRefs = (o) => {
  refs = {}; own.clear();
  for (const [id, t] of Object.entries(o || {})) {
    const i = cards.findIndex((c) => c.id === id), b = typeof t === 'string' ? atob(t) : '';
    if (i < 0 || !db || b.length !== db.out || db.row[i] !== 65535) continue;
    refs[id] = t;
    own.set(i, Float32Array.from(b, (c) => ((c.charCodeAt(0) << 24) >> 24) / db.scale));
  }
};
export const refsOut = () => JSON.parse(localStorage.getItem(KEY) || '{}');
export function refsIn(o) { localStorage.setItem(KEY, JSON.stringify(o || {})); if (db) readRefs(o); }
export const taught = () => own.size;
// im: la carta già ritagliata. Restituisce true se ha imparato qualcosa di nuovo.
export function teach(card, im) {
  const i = cards.indexOf(card);
  if (!db || i < 0 || db.row[i] !== 65535) return false;
  const E = see(im, [{ x: 0, y: 0 }, { x: im.w, y: 0 }, { x: im.w, y: im.h }, { x: 0, y: im.h }]);
  refs[card.id] = btoa(String.fromCharCode(...Array.from(E, (v) => Math.max(-127, Math.min(127, Math.round(v * db.scale))) & 255)));
  try { localStorage.setItem(KEY, JSON.stringify(refs)); } catch (e) { return false; }
  readRefs(refs);
  return true;
}
export function unteach(card) { if (refs[card.id]) { delete refs[card.id]; localStorage.setItem(KEY, JSON.stringify(refs)); readRefs(refs); } }

// Campiona la carta (angoli as, ad, bd, bs in pixel di im) su una griglia regolare.
export function sample(im, q, W = GW, H = GH) {
  const [p0, p1, p2, p3] = q, D = im.d, w = im.w, h = im.h;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y, den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, i = (dx1 * dy3 - dx3 * dy1) / den;
  const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + i * p3.x, d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + i * p3.y;
  const S = new Float32Array(W * H * 3);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 3) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H, z = g * u + i * v + 1;
    const X = Math.min(w - 1.001, Math.max(0, (a * u + b * v + p0.x) / z - 0.5)), Y = Math.min(h - 1.001, Math.max(0, (d * u + e * v + p0.y) / z - 0.5));
    const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, p = (yi * w + xi) * 4, r = p + w * 4;
    for (let c = 0; c < 3; c++) S[o + c] = (D[p + c] * (1 - fx) + D[p + 4 + c] * fx) * (1 - fy) + (D[r + c] * (1 - fx) + D[r + 4 + c] * fx) * fy;
  }
  return S;
}

export function features(S) {
  const F = new Float32Array(CELLS * (3 + BINS)), area = SW * SH, L = new Float32Array(GW * GH), m = [0, 0, 0];
  for (let y = 0, o = 0, k = 0; y < GH; y++) for (let x = 0; x < GW; x++, o += 3, k++) {
    const cell = (((y / SH) | 0) * CX + ((x / SW) | 0)) * 3;
    for (let c = 0; c < 3; c++) { F[cell + c] += S[o + c] / area; m[c] += S[o + c] / (GW * GH); }
    L[k] = 0.3 * S[o] + 0.59 * S[o + 1] + 0.11 * S[o + 2];
  }
  let sq = 0;
  for (let k = 0; k < CELLS * 3; k++) { F[k] -= m[k % 3]; sq += F[k] * F[k]; }
  const norm = Math.sqrt(sq / (CELLS * 3)) + 4;
  for (let k = 0; k < CELLS * 3; k++) F[k] = (F[k] / norm) * 0.5;
  const base = CELLS * 3;
  for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
    const k = y * GW + x, gx = L[k + 1] - L[k - 1], gy = L[k + GW] - L[k - GW], mag = Math.sqrt(gx * gx + gy * gy);
    if (!mag) continue;
    let t = Math.atan2(gy, gx);
    if (t < 0) t += Math.PI;
    t = (t / Math.PI) * BINS;
    const lo = Math.floor(t), f = t - lo, cell = base + (((y / SH) | 0) * CX + ((x / SW) | 0)) * BINS;
    F[cell + (lo % BINS)] += (mag * (1 - f)) / area;
    F[cell + ((lo + 1) % BINS)] += (mag * f) / area;
  }
  for (let c = 0; c < CELLS; c++) {
    let s = 6;
    for (let b = 0; b < BINS; b++) s += F[base + c * BINS + b];
    for (let b = 0; b < BINS; b++) F[base + c * BINS + b] = Math.sqrt(F[base + c * BINS + b] / s);
  }
  return F;
}

export function embed(F) {
  const { dim, out, mean, proj } = db, E = new Float32Array(out);
  for (let i = 0; i < dim; i++) { const v = F[i] - mean[i], r = i * out; for (let j = 0; j < out; j++) E[j] += v * proj[r + j]; }
  let n = 0;
  for (let j = 0; j < out; j++) n += E[j] * E[j];
  n = Math.sqrt(n) || 1;
  for (let j = 0; j < out; j++) E[j] /= n;
  return E;
}
export const see = (im, q) => embed(features(sample(im, q)));

// Le `k` carte più somiglianti: [{ i: posizione in cards, s: somiglianza -1..1 }]
export function nearest(E, k = 12) {
  const { n, out, codes, scale, row } = db, top = [];
  let least = -2;
  for (let i = 0; i < n; i++) {
    const r = row[i];
    if (r === 65535) continue;
    let s = 0;
    for (let j = 0, p = r * out; j < out; j++) s += E[j] * codes[p + j];
    if (s <= least && top.length === k) continue;
    let at = top.length;
    while (at > 0 && top[at - 1].s < s) at--;
    top.splice(at, 0, { i, s });
    if (top.length > k) top.pop();
    least = top[top.length - 1].s;
  }
  for (const t of top) t.s /= scale;
  if (!own.size) return top;
  for (const i of own.keys()) top.push({ i, s: likeness(E, i) });
  return top.sort((a, b) => b.s - a.s).slice(0, k);
}
// Solo quanto somiglia alla carta più vicina, circa tre volte più in fretta: serve a provare tanti contorni.
// Primo passo su una parte dell'impronta, poi il conto intero sulle 500 più promettenti.
const HEAD = 40;
let part = null;
const eq = new Int32Array(HEAD), tally = new Int32Array(512);
export function closest(E) {
  const { have, out, codes, scale } = db;
  if (!part || part.length !== have) part = new Int32Array(have);
  let lo = 1e9, hi = -1e9, best = -2;
  for (let j = 0; j < HEAD; j++) eq[j] = Math.round(E[j] * 2000);
  for (let r = 0, p = 0; r < have; r++, p += out) {
    let s = 0;
    for (let j = 0; j < HEAD; j++) s = (s + Math.imul(eq[j], codes[p + j])) | 0;
    part[r] = s;
    if (s > hi) hi = s; if (s < lo) lo = s;
  }
  const z = 511 / (hi - lo || 1);
  tally.fill(0);
  for (let r = 0; r < have; r++) tally[((part[r] - lo) * z) | 0]++;
  let cut = 511;
  for (let n = 0; cut > 0 && (n += tally[cut]) < 500;) cut--;
  for (let r = 0; r < have; r++) {
    if ((((part[r] - lo) * z) | 0) < cut) continue;
    let s = 0;
    for (let j = 0, p = r * out; j < out; j++) s += E[j] * codes[p + j];
    if (s > best) best = s;
  }
  best /= scale;
  for (const i of own.keys()) best = Math.max(best, likeness(E, i));
  return best;
}
export function likeness(E, i) {
  const { out, codes, scale, row } = db;
  let s = 0;
  const mine = own.get(i);
  if (mine) { for (let j = 0; j < out; j++) s += E[j] * mine[j]; return s; }
  if (row[i] === 65535) return 0;
  for (let j = 0, p = row[i] * out; j < out; j++) s += E[j] * codes[p + j];
  return s / scale;
}

/* ---- allineamento con l'immagine del catalogo ----
   Sposta i quattro angoli finché la foto coincide con quella originale: toglie bustina, storture e bordi in più. */
export function align(im, quad, ref) {
  const W = 45, H = 63;
  const grey = (S) => { // contrasto locale: conta il disegno, non la luce
    const L = new Float32Array(W * H);
    for (let k = 0; k < L.length; k++) L[k] = 0.3 * S[k * 3] + 0.59 * S[k * 3 + 1] + 0.11 * S[k * 3 + 2];
    const O = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, q = 0, n = 0;
      for (let b = Math.max(0, y - 4); b <= Math.min(H - 1, y + 4); b += 2) for (let a = Math.max(0, x - 4); a <= Math.min(W - 1, x + 4); a += 2) { const v = L[b * W + a]; s += v; q += v * v; n++; }
      O[y * W + x] = (L[y * W + x] - s / n) / (Math.sqrt(Math.max(0, q / n - (s / n) ** 2)) + 8);
    }
    return O;
  };
  const R = grey(sample(ref, [{ x: 0, y: 0 }, { x: ref.w, y: 0 }, { x: ref.w, y: ref.h }, { x: 0, y: ref.h }], W, H));
  const score = (q) => {
    const G = grey(sample(im, q, W, H));
    let a = 0, b = 0, c = 0;
    for (let k = 0; k < G.length; k++) { a += G[k] * R[k]; b += G[k] * G[k]; c += R[k] * R[k]; }
    return a / Math.sqrt(b * c || 1);
  };
  const w = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
  const cx = quad.reduce((s, p) => s + p.x, 0) / 4, cy = quad.reduce((s, p) => s + p.y, 0) / 4;
  let q = quad, best = score(q);
  const first = best, trial = (n) => { const s = score(n); if (s > best + 1e-5) { best = s; q = n; return true; } return false; };
  for (const z of [0.9, 0.93, 0.955, 0.975, 1.025, 1.05]) trial(quad.map((p) => ({ x: cx + (p.x - cx) * z, y: cy + (p.y - cy) * z })));
  for (let d = w * 0.024; d > w * 0.0012; d /= 2) {
    for (let turn = 0; turn < 3; turn++) {
      let moved = false;
      for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
        for (const set of [[0, 1, 2, 3], [0, 1], [1, 2], [2, 3], [3, 0], [0], [1], [2], [3]]) {
          if (trial(q.map((p, i) => (set.includes(i) ? { x: p.x + dx, y: p.y + dy } : p)))) moved = true;
        }
      }
      if (!moved) break;
    }
  }
  return { quad: q, first, score: best };
}
