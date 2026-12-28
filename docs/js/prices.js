// Prezzi Cardmarket tramite l'API gratuita TCGdex, che ripubblica la guida prezzi giornaliera.
import * as store from './store.js';

export const prices = new Map(); // id prodotto Cardmarket -> {cm, at, last, hist}
const FIELDS = ['avg', 'low', 'trend', 'avg1', 'avg7', 'avg30'];
const API = 'https://api.tcgdex.net/v2';
const HALF_DAY = 12 * 3600e3;

export async function load() {
  for (const p of await store.all('prices')) prices.set(p.cm, p);
}

// Ogni risposta contiene i prezzi di tutte le varianti della carta, ciascuna con il suo idProduct.
export function extract(json) {
  const found = new Map();
  const add = (p) => { if (p && p.idProduct) found.set(p.idProduct, p); };
  add(json.pricing && json.pricing.cardmarket);
  for (const v of json.variants_detailed || []) add(v.pricing && v.pricing.cardmarket);
  return [...found.values()];
}

export function record(old, p, now = Date.now()) {
  const d = String(p.updated || new Date(now).toISOString()).slice(0, 10);
  const last = { d };
  for (const f of FIELDS) {
    if (p[f] > 0) last[f] = p[f];
    if (p[`${f}-holo`] > 0) last[`${f}-holo`] = p[`${f}-holo`];
  }
  const hist = (old ? old.hist : []).filter((h) => h.d !== d);
  hist.push({ d, t: last.trend || 0, h: last['trend-holo'] || 0 });
  hist.sort((a, b) => (a.d < b.d ? -1 : 1));
  return { cm: p.idProduct, at: now, last, hist };
}

export async function fetchCard(card) {
  const res = await fetch(`${API}/${card.it ? 'it' : 'en'}/cards/${encodeURIComponent(card.id)}`);
  if (!res.ok) throw new Error(`prezzi non disponibili (${res.status})`);
  for (const p of extract(await res.json())) {
    const rec = record(prices.get(p.idProduct), p);
    prices.set(rec.cm, rec);
    await store.put('prices', rec);
  }
}

export const cmOf = (card, v) => v.cm || (card.variants.find((x) => x.cm) || {}).cm || 0;
export const stale = (card, v) => {
  const p = prices.get(cmOf(card, v));
  return !p || Date.now() - p.at > HALF_DAY;
};

/* Su Cardmarket normale e reverse condividono spesso lo stesso prodotto: i campi "-holo" sono
   quelli della reverse. Se invece la reverse ha un prodotto suo (es. Master Ball) valgono i campi base. */
function holoFirst(card, v) {
  if (!v.key.startsWith('reverse')) return false;
  const cm = cmOf(card, v);
  return card.variants.some((x) => x !== v && !x.key.startsWith('reverse') && cmOf(card, x) === cm);
}

export function quote(card, v) {
  const p = prices.get(cmOf(card, v));
  if (!p) return null;
  const order = holoFirst(card, v) ? ['-holo', ''] : ['', '-holo'];
  const suf = order.find((s) => p.last[`trend${s}`] || p.last[`avg30${s}`]);
  if (suf === undefined) return null;
  const q = { d: p.last.d, shared: !v.cm };
  for (const f of FIELDS) q[f] = p.last[f + suf] || 0;
  // A volte la tendenza della fonte è palesemente sbagliata (0,02 € con una media di 192 €): vale la media.
  if (q.trend && q.avg7 && q.trend < q.avg7 / 20 && q.trend < q.low) q.trend = q.avg7;
  q.value = q.trend || q.avg30;
  q.hist = p.hist.map((h) => ({ d: h.d, v: suf ? h.h : h.t })).filter((h) => h.v > q.value / 100);
  return q;
}

export async function refresh(pairs, onStep) {
  const todo = [...new Map(pairs.map((c) => [c.id, c])).values()];
  let done = 0, failed = 0, i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < todo.length) {
      const c = todo[i++];
      try { await fetchCard(c); } catch (e) { failed++; }
      onStep(++done, todo.length);
    }
  }));
  return { done, failed };
}
