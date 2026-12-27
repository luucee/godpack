import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseNumbers, parseHp, numKey, fuzzyIn, rank, isSure } from '../docs/js/match.js';

globalThis.fetch = async (u) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(u, 'utf8')) });
const cat = await import('../docs/js/catalog.js');
await cat.load();
const first = (name, bottom) => rank(cat.cards, { name, bottom });

test('numeri stampati', () => {
  assert.deepEqual(parseNumbers('G SVI IT 025/198 ●'), [{ key: '25', total: 198 }]);
  assert.deepEqual(parseNumbers('TG01/TG30'), [{ key: 'TG1', total: 30 }]);
  assert.deepEqual(parseNumbers('4/1O2'), [{ key: '4', total: 102 }]);
  assert.deepEqual(parseNumbers('SVP IT 044'), [{ key: '44', total: 0 }]);
  assert.deepEqual(parseNumbers('©1999 Nintendo'), []);
  assert.equal(numKey('001'), '1'); assert.equal(numKey('TG01'), 'TG1');
  assert.equal(parseHp('Charizard-ex PS330'), 330); assert.equal(parseHp('80 PS'), 80);
});
test('fuzzy', () => { assert.equal(fuzzyIn('mew', 'basemewps60'), 1); assert.ok(fuzzyIn('charizard', 'basecharlzardps') > 0.85); });
test('riconosce anche con lettura sporca', () => {
  for (const [n, b, id] of [
    ['FASE2 Charizard-ex PS330', 'MEW IT 006/165', 'sv03.5-006'],
    ['Alakazarn 80 PS', '1/102 *', 'base1-1'],
    ['FASE 1 Flareon PS 110', 'TGO1/TG30', 'swsh9tg-TG01'],
    ['Mewtwo 60 PS', '10/102', 'base1-10'],
  ]) { const r = first(n, b); assert.equal(r[0].card.id, id); assert.ok(isSure(r), id); }
});
test('solo il nome non basta per dirsi sicuri', () => assert.ok(!isSure(first('Pikachu PS 60', ''))));
test('testo illeggibile non produce carte', () => assert.equal(first('~~ ..', '').length, 0));
test('ogni carta con nome e numero perfetti risale a sé stessa', () => {
  let ok = 0, n = 0; const bad = [];
  for (let i = 0; i < cat.cards.length; i += 37) {
    const c = cat.cards[i]; if (!c.key || !c.set.total || !/^\d/.test(c.num)) continue;
    n++; const r = first(`${c.name} PS${c.hp}`, `${c.set.code} ${c.num}/${String(c.set.total).padStart(3, '0')}`);
    if (r[0].card === c) ok++; else bad.push(`${c.id} ${c.name} -> ${r[0].card.id}`);
  }
  console.log(`${ok}/${n}`, bad.slice(0, 12));
  assert.ok(ok / n > 0.97);
});
test('le ristampe con il numero originale non sono mai date per certe', () => {
  const r = first('Charizard 120 PS', '4/102');
  assert.equal(r[0].card.id, 'base1-4'); assert.ok(!isSure(r));
  assert.ok(r[0].card.twins.some((c) => c.id === '30th-c-001'));
});
test('Pikachu del 30°: conta 023/128, non 01/30', () => {
  const r = first('BASE Pikachu PS70', '30C IT 023/128 01/30');
  assert.equal(r[0].card.id, '30th-023');
  assert.ok(first('Pikachu PS 60', '045/128 14/30').every((x) => x.card.id !== '30th-c-014' || x.score < 1.5));
});
test('la pre-evoluzione non ruba il nome', () => assert.equal(first('FASE 1 Musharna Si evolve da Munna PS 100', '89/236')[0].card.id, 'sm11-89'));

test('mai certa se di una omonima manca l’illustrazione', () => {
  const card = { twins: null }, a = { card, named: true, art: 0.94, score: 2 };
  assert.ok(!isSure([a, { card, named: true, score: 1.9 }]));
  assert.ok(isSure([a, { card, named: true, art: 0.3, score: 1.9 }]));
});
test('mai certa se il numero letto è di un’altra carta', () => {
  const card = { twins: null }, a = { card, named: true, art: 0.94, score: 2 };
  assert.ok(!isSure([a, { card, named: false, exact: true, art: 0, score: 1.1 }]));
});
