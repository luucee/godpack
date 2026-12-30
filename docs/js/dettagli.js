// Dettagli letti in rete quando servono: testo della carta (TCGdex) e descrizioni del Pokédex (PokeAPI).
import * as media from './media.js';

const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f().catch((e) => { cache.delete(k); throw e; })); return cache.get(k); };
const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };
const card = (c, lang) => json(`https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(c.id)}`);
// Se nella fonte italiana mancano i nomi di attacchi o abilità, li completa dall'inglese (english: true).
export const details = (c) => once(c.id, async () => {
  const d = await card(c, c.it ? 'it' : 'en'), bare = (k) => (d[k] || []).some((x) => !x.name);
  if (!c.it || !(bare('attacks') || bare('abilities'))) return d;
  const e = await card(c, 'en').catch(() => null);
  if (!e) return d;
  for (const k of ['attacks', 'abilities']) if (bare(k) && e[k]) d[k] = e[k];
  return { ...d, english: true };
});
export const flavor = async (n, versions) => (media.on() ? once(`dex${n}`, async () => {
  const d = await json(`https://raw.githubusercontent.com/PokeAPI/api-data/master/data/api/v2/pokemon-species/${n}/index.json`), seen = new Map();
  for (const f of d.flavor_text_entries) if (f.language.name === 'it') { const t = f.flavor_text.replace(/\s+/g, ' ').trim(), v = versions[f.version.name] || f.version.name; seen.set(t, seen.has(t) ? `${seen.get(t)}, ${v}` : v); }
  return [...seen];
}) : []);
export const artwork = (id) => media.url(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`);
const REGION = [['alola', /di Alola|^Alolan /], ['galar', /di Galar|^Galarian /], ['hisui', /di Hisui|^Hisuian /], ['paldea', /di Paldea|^Paldean /]];
// Dati del Pokémon n nella forma disegnata sulla carta: { b: [figura, altezza, peso, tipi, statistiche, abilità], label }
export const form = (dex, n, c) => { const p = dex.species[n], g = c && REGION.find(([, re]) => re.test(c.name)); return g && p.reg && p.reg[g[0]] ? { b: p.reg[g[0]], label: `forma di ${g[0][0].toUpperCase()}${g[0].slice(1)}` } : { b: p.b, label: '' }; };
// Linea evolutiva completa, dalla forma iniziale.
export function line(dex, n) {
  const S = dex.species; let root = n;
  while (S[root].from && S[S[root].from]) root = S[root].from;
  const walk = (k) => [k, ...Object.keys(S).filter((x) => S[x].from === +k).flatMap(walk)];
  return walk(root).map(Number);
}
