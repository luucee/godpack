import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as mu from '../docs/pc/museo.js';
import { ARTISTS, ROOMS, COLORS, ERAS } from '../docs/pc/arte.js';
import { SETS } from '../docs/pc/espansioni.js';
import { isMain } from '../docs/pc/story.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../docs/data/${f}`, import.meta.url)));
const cat = load('catalog.json'), extra = load('extra.json'), museum = load('museo.json'), bytes = readFileSync(new URL('../docs/data/colori.bin', import.meta.url));
const cards = [], art = new Map(), dexOf = new Map(), by = new Map();
for (const s of cat.sets) s.cards.forEach((r, i) => { const c = { id: `${s.id}-${r[0]}`, num: r[0], name: r[1], rarity: cat.rarities[r[2]], set: s }, x = [extra.sets[s.id][i]].flat(), a = extra.names[x[0]] || ''; cards.push(c); art.set(c, a); dexOf.set(c, x.slice(1)); if (a) (by.get(a) || by.set(a, []).get(a)).push(c); });
const find = (id) => cards.find((c) => c.id === id), artist = (c) => art.get(c), dex = (c) => dexOf.get(c);
const ids = museum.scenes.flatMap((g) => g.r.flat()).filter((x) => typeof x === 'string');
mu.prepare(cards, bytes, museum);

test('testi: ogni illustratore, espansione e serie esiste nel catalogo', () => {
  for (const a of Object.keys(ARTISTS)) { assert.ok(by.has(a), a); assert.ok(mu.artistPage(a), `${a} senza fonte`); }
  for (const s of cat.sets.filter((x) => SETS[x.id])) assert.ok(mu.setPage(s), `${s.id} senza fonte`);
  const have = new Set(cat.sets.map((s) => s.id)); for (const s of Object.keys(SETS)) assert.ok(have.has(s), s);
  for (const s of cat.sets) assert.ok(ERAS[s.serie], `serie ${s.serie}`);
});
test('stanze: nessuna è vuota e ognuna ha una fonte', () => {
  for (const r of ROOMS) { assert.ok(cards.some((c) => r.pick(c, { artist })), r.id); assert.ok(r.src.length, r.id); }
});
test('scene: le carte citate esistono e i gruppi si ritrovano dalla carta', () => {
  const have = new Set(cards.map((c) => c.id)); assert.deepEqual(ids.filter((i) => !have.has(i)), []);
  assert.ok(mu.scenesOf(find('swshp-SWSH211')).some((g) => g.cards.includes(find('swshp-SWSH212'))));
  assert.deepEqual(mu.scenesOf(find('base1-4')), []);
});
test('colori: un file per tutto il catalogo, percorsi non vuoti né smisurati', () => {
  assert.equal(bytes.length, cards.length * 16);
  for (const k of COLORS) { const n = [...mu.moods().values()].filter((p) => p && k.on(p)).length; assert.ok(n > 60 && n < 4000, `${k.id}: ${n}`); }
  const p = mu.palette(find('base1-4')); assert.ok(p.length && Math.abs(p.reduce((s, x) => s + x[1], 0) - 1) < 1e-6);
});
test('somiglianza: non propone la stessa carta né due volte lo stesso nome', () => {
  const c = find('swsh7-215'), l = mu.alike(c); assert.equal(l.length, 12); assert.ok(!l.includes(c)); assert.equal(new Set(l.map((x) => x.name)).size, 12);
});
test('carriera: anni senza buchi e somma giusta', () => {
  const l = by.get('Mitsuhiro Arita'), k = mu.career(l, isMain, dex); assert.equal(k.first.set.date.slice(0, 4), '1999');
  assert.equal(k.years.reduce((s, y) => s + y[1], 0), l.filter((c) => isMain(c.set)).length); assert.equal(k.years.length, k.years.at(-1)[0] - k.years[0][0] + 1);
  assert.ok(mu.standing('Mitsuhiro Arita', by)); assert.equal(mu.standing('nessuno', by), null);
});
