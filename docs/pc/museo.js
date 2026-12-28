// Calcoli dell'enciclopedia: tavolozze delle illustrazioni, somiglianze di colore, carriere, scene. Nessun accesso alla pagina.
let P = null, at = null, W = null, L = null, S = null, all = [], groups = null, info = null;
const lin = (v) => (v > 10.31475 ? ((v / 255 + 0.055) / 1.055) ** 2.4 : v / 3294.6);

export function prepare(cards, bytes, museum) {
  all = cards; P = bytes; info = museum; at = new Map(cards.map((c, i) => [c, i])); S = null;
  const n = cards.length * 4; W = new Float32Array(n); L = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const r = lin(P[k * 4]), g = lin(P[k * 4 + 1]), b = lin(P[k * 4 + 2]);
    const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
    W[k] = P[k * 4 + 3] / 255; L[k * 3] = 0.2105 * l + 0.7936 * m - 0.0041 * s; L[k * 3 + 1] = 1.978 * l - 2.4286 * m + 0.4506 * s; L[k * 3 + 2] = 0.0259 * l + 0.7828 * m - 0.8087 * s;
  }
  const id = new Map(cards.map((c) => [c.id, c]));
  groups = new Map();
  for (const g of museum.scenes) {
    g.rows = g.r.map((row) => row.map((x) => (typeof x === 'string' ? id.get(x) : x)).filter(Boolean));
    g.cards = [...new Set(g.rows.flat().filter((x) => x.id))];
    for (const c of g.cards) (groups.get(c) || groups.set(c, []).get(c)).push(g);
  }
}
export const scenes = (kind) => info.scenes.filter((g) => g.k === kind && g.cards.length > 1);
export const scenesOf = (c) => (groups.get(c) || []).filter((g) => g.cards.length > 1);
export const artistPage = (a) => info.artists[a] || null;
export const setPage = (s) => info.sets[s.id] || null;

const css = (r, g, b) => `rgb(${r},${g},${b})`;
// i quattro colori dominanti, dal più presente: [colore css, quota 0-1]
export function palette(c) {
  const i = at.get(c) * 4, out = [];
  for (let k = i; k < i + 4; k++) if (W[k]) out.push([css(P[k * 4], P[k * 4 + 1], P[k * 4 + 2]), W[k]]);
  const t = out.reduce((a, x) => a + x[1], 0);
  return out.map(([x, w]) => [x, w / t]).sort((a, b) => b[1] - a[1]);
}
const inside = (h, a, b) => (a < b ? h >= a && h < b : h >= a || h < b);
// misure usate dai percorsi per colore: luce media, saturazione media e massima, quota delle famiglie di tinta
export function mood(c) {
  const i = at.get(c) * 4, o = { l: 0, c: 0, max: 0, cool: 0, warm: 0, green: 0, blue: 0, pink: 0 }; let t = 0;
  for (let k = i; k < i + 4; k++) {
    const w = W[k]; if (!w) continue;
    const a = L[k * 3 + 1], b = L[k * 3 + 2], ch = Math.hypot(a, b), h = (Math.atan2(b, a) * 57.29578 + 360) % 360;
    t += w; o.l += w * L[k * 3]; o.c += w * ch; if (w > 0.05 && ch > o.max) o.max = ch;
    if (ch > 0.03) { if (inside(h, 200, 325)) o.cool += w; if (inside(h, 20, 100)) o.warm += w; if (inside(h, 110, 170)) o.green += w; if (inside(h, 190, 275)) o.blue += w; if (inside(h, 325, 18)) o.pink += w; }
  }
  if (!t) return null;
  for (const k of ['l', 'c', 'cool', 'warm', 'green', 'blue', 'pink']) o[k] /= t;
  return o;
}
export const moods = () => { if (!S) S = new Map(all.map((c) => [c, mood(c)])); return S; };

// distanza fra due tavolozze: ogni colore cerca il più vicino nell'altra, pesato per quanto è presente
export function alike(c, max = 12, skip = () => false) {
  const i = at.get(c) * 4; if (!W[i] && !W[i + 1] && !W[i + 2] && !W[i + 3]) return [];
  const out = [], wi = W[i] + W[i + 1] + W[i + 2] + W[i + 3], best = new Float32Array(4);
  for (let j = 0; j < all.length; j++) {
    const o = j * 4, wj = W[o] + W[o + 1] + W[o + 2] + W[o + 3];
    if (!wj || all[j] === c) continue;
    best.fill(9); let d = 0;
    for (let a = 0; a < 4; a++) {
      if (!W[i + a]) continue;
      let m = 9; const u = (i + a) * 3;
      for (let b = 0; b < 4; b++) { if (!W[o + b]) continue; const v = (o + b) * 3, x = Math.hypot(L[u] - L[v], 2.2 * (L[u + 1] - L[v + 1]), 2.2 * (L[u + 2] - L[v + 2])); if (x < m) m = x; if (x < best[b]) best[b] = x; }
      d += m * W[i + a] / wi;
    }
    for (let b = 0; b < 4; b++) if (W[o + b]) d += best[b] * W[o + b] / wj;
    out.push([d, all[j]]);
  }
  out.sort((a, b) => a[0] - b[0]);
  const seen = new Set([c.name]), l = [];
  for (const [d, x] of out) { if (d < 0.02 || seen.has(x.name) || skip(x)) continue; seen.add(x.name); l.push(x); if (l.length === max) break; } // sotto 0,02 è la stessa illustrazione ristampata
  return l;
}

// i colori di un gruppo di carte, riuniti per tinta: [colore, quota], dal più presente
export function colorsOf(cards) {
  const bins = new Map(); let t = 0;
  for (const c of cards) for (let k = at.get(c) * 4, e = k + 4; k < e; k++) {
    const w = W[k]; if (!w) continue;
    const l = L[k * 3], a = L[k * 3 + 1], b = L[k * 3 + 2], ch = Math.hypot(a, b), h = (Math.atan2(b, a) * 57.29578 + 360) % 360;
    const key = ch < 0.035 ? `g${l < 0.4 ? 0 : l < 0.72 ? 1 : 2}` : `${Math.floor(((h + 15) % 360) / 30)}${l < 0.55 ? 'a' : 'b'}`, q = w * (0.02 + ch), o = bins.get(key) || bins.set(key, [0, 0, 0, 0, 0]).get(key);
    o[0] += w; o[4] += q; for (let j = 0; j < 3; j++) o[j + 1] += q * P[k * 4 + j]; t += w;
  }
  const l = [...bins.values()].sort((a, b) => b[0] - a[0]).slice(0, 9), s = l.reduce((x, o) => x + o[0], 0);
  return t ? l.map((o) => [css(...[1, 2, 3].map((j) => Math.round(o[j] / o[4]))), o[0] / s]) : [];
}

const count = (l) => { const m = new Map(); for (const x of l) m.set(x, (m.get(x) || 0) + 1); return m; };
const older = (a, b) => (a.set.date < b.set.date ? -1 : a.set.date > b.set.date ? 1 : 0);
// date delle raccolte speciali (promo) coprono anni interi: per la carriera contano le espansioni principali quando ci sono
export function career(cards, main, dex) {
  const l = cards.filter((c) => main(c.set)), k = (l.length ? l : [...cards]).sort(older), y = (c) => +c.set.date.slice(0, 4), years = [];
  const n = count(k.map(y));
  for (let i = y(k[0]); i <= y(k[k.length - 1]); i++) years.push([i, n.get(i) || 0]);
  return { first: k[0], last: k[k.length - 1], years, sets: count(k.map((c) => c.set)), pokemon: [...count(cards.flatMap(dex))].sort((a, b) => b[1] - a[1]) };
}
// a che punto stanno luce e intensità dei colori fra gli illustratori con abbastanza carte
export function standing(name, byArtist, min = 40) {
  const m = moods(), l = [];
  for (const [a, cs] of byArtist) { const v = cs.map((c) => m.get(c)).filter(Boolean); if (v.length >= min) l.push({ a, l: v.reduce((s, x) => s + x.l, 0) / v.length, c: v.reduce((s, x) => s + x.c, 0) / v.length }); }
  if (!l.some((x) => x.a === name)) return null;
  const pos = (k) => l.slice().sort((x, y) => y[k] - x[k]).findIndex((x) => x.a === name) / (l.length - 1);
  return { of: l.length, light: pos('l'), vivid: pos('c') };
}
// una carta per serie: la più rappresentativa è quella a figura intera, altrimenti la prima
const FULL = /illustration rare|Ultra Rare|Hyper|Secret|Rainbow|Shiny/i;
export function through(cards, main) {
  const by = new Map();
  for (const c of [...cards].sort(older)) if (main(c.set)) (by.get(c.set.serie) || by.set(c.set.serie, []).get(c.set.serie)).push(c);
  return [...by.values()].map((l) => l.find((c) => c.rarity === 'Special illustration rare') || l.find((c) => c.rarity === 'Illustration rare') || l.find((c) => FULL.test(c.rarity)) || l[0]);
}
