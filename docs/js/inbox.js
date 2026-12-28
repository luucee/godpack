// Foto in attesa di una tua conferma: vengono dalla scansione multipla o da una versione precedente dell'app.
import * as art from './art.js';
import * as store from './store.js';
import * as photos from './photos.js';
import { small } from './vision.js';
import { session } from './recog.js';

export const scans = new Map(); // stato: wait (in coda), ask (da confermare), none (non riconosciuta)
let running = false, onChange = () => {};
export function listen(change) { onChange = change; }

export async function load() {
  scans.clear();
  for (const s of (await store.all('scans')).sort((a, b) => a.at - b.at)) scans.set(s.id, s);
}
export async function add(s) { await store.put('scans', s); scans.set(s.id, s); onChange(); }
export async function back(s) { scans.set(s.id, s); await store.put('scans', s); onChange(); } // annulla un'eliminazione
export async function hide(id) { scans.delete(id); await store.del('scans', id); onChange(); } // la foto si elimina dopo, se non annulli
export async function take(id) { scans.delete(id); await store.del('scans', id); onChange(); } // la foto resta alla carta
export async function discard(id) { scans.delete(id); await store.del('scans', id); await photos.remove(id); onChange(); }
export const toConfirm = () => [...scans.values()].filter((s) => s.state !== 'wait').sort((a, b) => a.at - b.at);

export async function run() {
  if (running) return;
  running = true;
  try {
    for (const s of [...scans.values()].filter((x) => x.state === 'wait')) {
      const card = await photos.canvas(s.id);
      if (!card) { await take(s.id); continue; }
      await art.load();
      const found = await identify(card);
      if (!scans.has(s.id)) continue;
      s.cand = found.list.map((c) => c.id); s.clues = found.clues;
      s.state = s.cand.length ? 'ask' : 'none';
      await store.put('scans', s);
      onChange();
    }
  } finally { running = false; }
}

// Una foto già ritagliata.
export async function identify(card) {
  const one = session(), im = small(card, card.width, card.height, 400);
  one.look(im, [{ x: 0, y: 0 }, { x: im.w, y: 0 }, { x: im.w, y: im.h }, { x: 0, y: im.h }]);
  let r = one.verdict();
  for (let n = 0; n < 2 && !r.sure; n++) {
    const copy = document.createElement('canvas');
    copy.width = card.width; copy.height = card.height;
    copy.getContext('2d', { willReadFrequently: true }).drawImage(card, 0, 0);
    await one.read(copy);
    r = one.verdict();
  }
  card.width = 0;
  return { sure: r.sure, clues: r.clues, list: r.sure ? [r.sure, ...r.list.filter((c) => c !== r.sure)] : r.list };
}
