import test from 'node:test';
import assert from 'node:assert/strict';
import { prices, record, extract, quote } from '../docs/js/prices.js';

const guide = (o) => ({ idProduct: 1, updated: '2026-12-26T02:00:00Z', avg: 2, low: 1, trend: 2.5, avg30: 2, 'trend-holo': 6, 'avg30-holo': 5, ...o });
const card = { variants: [{ key: 'normal|', cm: 1 }, { key: 'reverse|', cm: 1 }, { key: 'reverse|masterball', cm: 9 }, { key: 'normal|staff', cm: 0 }] };

test('una riga per prodotto', () => assert.equal(extract({ pricing: { cardmarket: guide() }, variants_detailed: [{ pricing: { cardmarket: guide() } }, { pricing: { cardmarket: guide({ idProduct: 9 }) } }, {}] }).length, 2));
test('lo storico ha un punto al giorno', () => {
  let r = record(null, guide()); r = record(r, guide({ trend: 3 })); r = record(r, guide({ trend: 4, updated: '2026-12-27T02:00:00Z' }));
  assert.deepEqual(r.hist.map((h) => h.t), [3, 4]);
});
test('normale, reverse e Master Ball usano il prezzo giusto', () => {
  prices.set(1, record(null, guide())); prices.set(9, record(null, guide({ idProduct: 9, trend: 40 })));
  assert.equal(quote(card, card.variants[0]).value, 2.5);
  assert.equal(quote(card, card.variants[1]).value, 6);
  assert.equal(quote(card, card.variants[2]).value, 40);
  assert.equal(quote(card, card.variants[3]).shared, true);
});
test('prezzi a zero o assenti', () => { prices.set(1, record(null, { idProduct: 1, trend: 0 })); assert.equal(quote(card, card.variants[0]), null); });
