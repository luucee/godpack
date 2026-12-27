// Coda delle carte fotografate: la foto è già salva, l'analisi avviene dopo e riprende se chiudi l'app.
import * as V from './vision.js';
import * as ocr from './ocr.js';
import * as store from './store.js';
import * as photos from './photos.js';
import { rank, isSure } from './match.js';
import { cards, image } from './catalog.js';

// stato: wait (in coda), ask (da confermare), none (non riconosciuta)
export const scans = new Map();
export let current = null;
let running = false, onChange = () => {}, onSure = async () => {};
export function listen(change, sure) { onChange = change; onSure = sure; }

export async function load() {
  scans.clear();
  for (const s of (await store.all('scans')).sort((a, b) => a.at - b.at)) scans.set(s.id, s);
}

// `hold`: per un attimo la foto può ancora essere sostituita da una più nitida della stessa carta.
export async function push(id, card, { dup = false, hold = 0 } = {}) {
  await photos.save(id, card);
  card.width = 0;
  const s = { id, at: Date.now(), state: 'wait', dup, cand: [] };
  await store.put('scans', s);
  scans.set(id, { ...s, ready: Date.now() + hold });
  onChange();
  run();
}
export async function improve(id, card) {
  const s = scans.get(id);
  if (s && s.state === 'wait' && current !== id) { s.ready = Date.now() + 400; await photos.save(id, card); onChange(); }
  card.width = 0;
}
export async function take(id) { scans.delete(id); await store.del('scans', id); onChange(); } // la foto resta alla carta
export async function discard(id) { scans.delete(id); await store.del('scans', id); await photos.remove(id); onChange(); }
export const waiting = () => [...scans.values()].filter((s) => s.state === 'wait').length;
export const toConfirm = () => [...scans.values()].filter((s) => s.state !== 'wait');

export async function run() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const s = [...scans.values()].find((x) => x.state === 'wait');
      if (!s) break;
      const wait = (s.ready || 0) - Date.now();
      if (wait > 0) { await new Promise((ok) => setTimeout(ok, wait)); continue; }
      current = s.id;
      onChange();
      let result = [];
      try {
        const card = await photos.canvas(s.id);
        if (!card) { await take(s.id); continue; }
        result = await identify(card);
        s.fail = 0;
      } catch (e) {
        // Motore OCR non ancora scaricato (primo uso senza rete): lascia in coda, si riprova alla prossima apertura.
        s.fail = (s.fail || 0) + 1;
        if (s.fail < 3) { await new Promise((ok) => setTimeout(ok, 1500)); continue; }
        if (!navigator.onLine) break;
      }
      if (!scans.has(s.id)) continue; // scartata nel frattempo
      s.cand = result.map((r) => r.card.id);
      if (isSure(result) && !s.dup) await onSure(s, result[0].card);
      else {
        s.state = result.length ? 'ask' : 'none';
        const { ready, fail, ...keep } = s;
        await store.put('scans', keep);
      }
    }
  } finally { running = false; current = null; onChange(); }
}

export async function identify(card) {
  let result = await attempt(card);
  if (!isSure(result)) {
    // In bustina il ritaglio comprende il suo margine e il testo risulta spostato: rilegge stringendo un poco.
    const m = 0.026, w = card.width, h = card.height, inner = V.makeCanvas(w, h);
    inner.getContext('2d', { willReadFrequently: true }).drawImage(card, w * m, h * m, w * (1 - 2 * m), h * (1 - 2 * m), 0, 0, w, h);
    const again = await attempt(inner);
    inner.width = 0;
    if (isSure(again) || (again.length && (!result.length || again[0].score > result[0].score))) result = again;
  }
  card.width = 0;
  return result.filter((r) => r.score >= 0.75 && !(r.art < 0.4) && !(r.weak && !(r.art >= 0.75))).slice(0, 8);
}

async function attempt(card) {
  const read = await ocr.read(card);
  let result = rank(cards, read, 20, 0.5);
  if (!result.length || !result[0].named || result[0].score < 1.5) {
    read.name += `\n${await ocr.readNameAgain(card)}`;
    result = rank(cards, read, 20, 0.5);
  }
  // Senza fretta: se numero e nome non concordano rilegge il numero in tutti i modi.
  if (!result.length || !result[0].exact) {
    read.bottom += `\n${await ocr.readNumberAgain(card)}`;
    result = rank(cards, read, 20, 0.5);
  }
  if (result.length && !isSure(result)) await compareArt(card, result);
  return result;
}

// Spareggio tra candidate vicine confrontando l'illustrazione.
async function compareArt(card, result) {
  const mine = V.signature(card);
  await Promise.all(result.map(async (r) => {
    try {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      const loaded = new Promise((ok, no) => { im.onload = ok; im.onerror = no; setTimeout(no, 4000); });
      im.src = image(r.card);
      await loaded;
      r.art = V.similarity(mine, V.signature(im));
      r.score += 0.8 * Math.max(0, r.art);
    } catch (e) { /* offline o immagine assente: resta il punteggio del testo */ }
  }));
  result.sort((a, b) => b.score - a.score);
}
