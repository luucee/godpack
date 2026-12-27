import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prepare, story } from '../docs/pc/story.js';
import { sets, load } from '../docs/js/catalog.js';

const file = (f) => fs.readFileSync(new URL(`../docs/data/${f}`, import.meta.url), 'utf8');
globalThis.fetch = async (u) => new Response(fs.readFileSync(u));
await load();
const raw = JSON.parse(file('extra.json')), at = new Map();
for (const s of sets) s.cards.forEach((c, i) => { const r = raw.sets[s.id][i]; at.set(c, Array.isArray(r) ? r : [r]); });
const extra = { artist: (c) => raw.names[at.get(c)[0]] || '', dex: (c) => at.get(c).slice(1) };
prepare(sets, extra);
const of = (id) => story(sets.find((s) => s.id === id), extra);

test('illustratori e Pokédex sono allineati al catalogo', () => {
  const c = sets.find((s) => s.id === 'swsh12').cards.find((x) => x.num === '031');
  assert.equal(extra.artist(c), 'GIDORA'); assert.deepEqual(extra.dex(c), [726]);
});
test('ogni meccanica compare nell’espansione giusta', () => {
  for (const [id, k] of [['ex1', 'Pokémon-ex'], ['dp1', 'Pokémon LIV.X'], ['hgss1', 'Pokémon LEGGENDA'], ['bw4', 'Pokémon-EX'], ['xy1', 'MegaEvoluzioni'], ['xy8', 'Pokémon TURBO'], ['sm1', 'Pokémon-GX'], ['swsh1', 'Pokémon-V'], ['swsh1', 'Pokémon-VMAX'], ['swsh4', 'rarità Sorprendente'], ['swsh9', 'Pokémon V-ASTRO'], ['swsh10', 'Pokémon Lucenti'], ['sv01', 'Illustrazioni rare']]) assert.ok(of(id).kinds.includes(k), `${id}: ${k} non in ${of(id).kinds}`);
});
test('carte segrete e testo', () => {
  assert.equal(of('swsh12').secret, 20);
  assert.match(of('swsh12').text[0], /11 novembre 2022.*Spada e Scudo.*215 carte.*20 segrete/);
  assert.ok(sets.every((s) => !/undefined|NaN/.test(story(s, extra).text.join(' '))));
});
