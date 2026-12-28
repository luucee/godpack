// Quanto fidarsi di un riconoscimento. Quattro indizi separati danno una probabilità; oltre la soglia una carta
// entra da sola, sotto te la fa confermare. Pesi e soglia imparano dalle tue conferme e correzioni, sul telefono.
export const START = 0.95, LOWEST = 0.75, HIGHEST = 0.995;
const WRONG = 0.02; // errori tollerati fra le carte inserite da sole: 2 su 100
const KEY = 'trust', KEEP = 400;

// Pesi di partenza: base, disegno e distacco stimati da tools/build_art.py su carte mai viste; numero e nome fissati a mano.
export const PRIOR = [-2.64, 1.84, 2.12, 4, 1.2];
// Prove fatte prima di pubblicare: sopra 0,95 ne era giusto il 99,2%. Contano come un centinaio di tue conferme,
// così una correzione isolata non manda in dubbio tutte le carte seguenti; dalla seconda la soglia sale.
const TESTED = 110, CLEAR = { x: { art: 0.95, gap: 0.4, num: 0, name: 0 }, ok: true, n: 80 };
const PULL = 3; // quanto i pesi restano legati a quelli di partenza finché le conferme sono poche

// clues: { art: somiglianza 0..1 (null se il catalogo non ha l'immagine), gap: distacco dalla seconda, num: numero letto 0..1, name: nome letto 0/1 }
const row = (c) => [1, c.art == null ? 0 : (Math.min(0.95, c.art) - 0.7) / 0.15, c.art == null ? 0.5 : Math.max(-0.1, Math.min(0.4, c.gap)) / 0.15, Math.min(1, c.num || 0), c.name ? 1 : 0];
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const dot = (w, x) => w.reduce((s, v, i) => s + v * x[i], 0);
export const chance = (clues, w = PRIOR) => sigmoid(dot(w, row(clues)));

// Regressione logistica vicina ai pesi di partenza (metodo di Newton).
export function fit(events, prior = PRIOR) {
  const n = prior.length;
  let w = prior.slice();
  if (!events.length) return w;
  events = [CLEAR, ...events];
  const X = events.map((e) => row(e.x));
  for (let step = 0; step < 12; step++) {
    const g = w.map((v, i) => -PULL * (v - prior[i])), H = w.map((_, i) => w.map((__, j) => (i === j ? PULL : 0)));
    X.forEach((x, k) => {
      const p = sigmoid(dot(w, x)), m = events[k].n || 1, d = ((events[k].ok ? 1 : 0) - p) * m, q = p * (1 - p) * m;
      for (let i = 0; i < n; i++) { g[i] += d * x[i]; for (let j = 0; j < n; j++) H[i][j] += q * x[i] * x[j]; }
    });
    const d = solve(H, g), size = Math.max(...d.map(Math.abs));
    w = w.map((v, i) => v + d[i] * Math.min(1, 2 / (size || 1)));
    if (size < 1e-5) break;
  }
  // Un indizio a favore non può mai diventare contrario.
  return w.map((v, i) => (i ? Math.max(0.1, v) : v));
}
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = i + 1; r < n; r++) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (M[i][n] - M[i].slice(i + 1, n).reduce((s, v, k) => s + v * x[i + 1 + k], 0)) / M[i][i];
  return x;
}

// events: [{ p, ok }]. Dalla più permissiva alla più severa, la prima soglia che i fatti raccolti giustificano.
export function threshold(events) {
  const share = (list, prior) => (list.filter((e) => !e.ok).length + 0.4) / (list.length + prior);
  for (let k = Math.round(LOWEST * 100); k < HIGHEST * 100; k++) {
    const t = k / 100;
    const above = events.filter((e) => e.p >= t);
    if (t < START - 1e-9 ? share(above, 20) > WRONG + 1e-9 : (above.filter((e) => !e.ok).length + 0.9) / (above.length + TESTED) > WRONG) continue;
    // Per scendere sotto il punto di partenza servono prove proprio in quella fascia: circa 18 conferme giuste.
    if (t < START - 1e-9 && share(above.filter((e) => e.p < START), 2) > WRONG + 1e-9) continue;
    return t;
  }
  return HIGHEST;
}

/* ---- memoria ---- */
const valid = (e) => e && typeof e.id === 'string' && e.x && typeof e.x === 'object' && typeof e.ok === 'boolean' && (e.x.art === null || typeof e.x.art === 'number');
let events = [], state = null;
export function load(list) { events = Array.isArray(list) ? list.filter(valid).slice(-KEEP) : []; state = null; }
try { load(JSON.parse(localStorage.getItem(KEY))); } catch (e) { /* primo avvio */ }
const save = () => { events = events.slice(-KEEP); state = null; try { localStorage.setItem(KEY, JSON.stringify(events)); } catch (e) { /* memoria piena: si impara la prossima volta */ } };
const now = () => { if (!state) { const w = fit(events); state = { w, limit: threshold(events.map((e) => ({ p: chance(e.x, w), ok: e.ok }))) }; } return state; };

export const score = (clues) => chance(clues, now().w);
export const limit = () => now().limit;
export const dump = () => events;
export const stats = () => ({ right: events.filter((e) => e.ok).length, wrong: events.filter((e) => !e.ok).length });
// id: permette di cambiare idea su una carta già giudicata.
export function learn(id, clues, ok) {
  if (!clues) return;
  events = events.filter((e) => e.id !== id).concat({ id, x: clues, ok });
  save();
}
export function unlearn(id) { events = events.filter((e) => e.id !== id); save(); }
export function restore(list) { load(list); save(); }
export function forget() { events = []; save(); }
