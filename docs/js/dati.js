// Dati aggiuntivi inclusi nell'app: illustratore e Pokémon di ogni carta, Pokédex, classi trasversali.
import * as cat from './catalog.js';
import * as cl from './classi.js';

let names = [], job = null;
const more = new Map();
export const artistCards = new Map(), dexCards = new Map();
export let dexData = null;
export const artist = (c) => (more.has(c) ? names[more.get(c)[0]] || '' : ''), dex = (c) => (more.has(c) ? more.get(c).slice(1) : []);
const add = (m, k, c) => (m.get(k) || m.set(k, []).get(k)).push(c);
const get = async (f) => { const r = await fetch(new URL(`../data/${f}`, import.meta.url)); if (!r.ok) throw new Error('dati non disponibili'); return r.json(); };
export const load = () => { job = job || read().catch((e) => { job = null; throw e; }); return job; };
async function read() {
  const [x, d, g] = await Promise.all(['extra.json', 'pokedex.json', 'classi.json'].map(get));
  names = x.names;
  for (const s of cat.sets) s.cards.forEach((c, i) => {
    const r = x.sets[s.id][i]; more.set(c, Array.isArray(r) ? r : [r]);
    if (artist(c)) add(artistCards, artist(c), c);
    for (const n of dex(c)) add(dexCards, n, c);
  });
  cl.prepare(cat.sets, g);
  dexData = d;
}
