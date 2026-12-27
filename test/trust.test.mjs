import test from 'node:test';
import assert from 'node:assert/strict';
import { chance, fit, threshold, PRIOR, START, HIGHEST, LOWEST } from '../docs/js/trust.js';

const strong = { art: 0.9, gap: 0.4, num: 0, name: 0 }, twin = { art: 0.97, gap: 0, num: 0, name: 0 }, weak = { art: 0.45, gap: 0.03, num: 0, name: 0 };

test('il punteggio cresce con ogni indizio', () => {
  assert.ok(chance(strong) > START);
  assert.ok(chance(weak) < 0.1);
  assert.ok(chance(twin) < 0.8, 'disegno identico a un’altra carta: da solo non basta');
  assert.ok(chance({ ...twin, num: 1, name: 1 }) > START, 'il numero stampato scioglie il dubbio');
  assert.ok(chance({ art: null, gap: 0, num: 1, name: 1 }) > START, 'senza immagine valgono numero e nome');
});
test('senza conferme pesi e soglia restano quelli di partenza', () => {
  assert.deepEqual(fit([]), PRIOR);
  assert.equal(threshold([]), START);
});
test('molte conferme abbassano la soglia, gli errori ripetuti la alzano', () => {
  const ok = Array.from({ length: 40 }, () => ({ p: 0.88, ok: true }));
  assert.ok(threshold(ok) <= 0.88 && threshold(ok) >= LOWEST);
  assert.equal(threshold(ok.slice(0, 5)), START, 'poche conferme non bastano');
  assert.equal(threshold([{ p: 0.97, ok: false }]), START, 'un errore isolato non blocca l’ingresso automatico');
  assert.ok(threshold([{ p: 0.97, ok: false }, { p: 0.96, ok: false }]) > 0.96);
  assert.ok(threshold(Array(5).fill({ p: 0.999, ok: false })) <= HIGHEST);
  const one = [{ x: strong, ok: false }], w = fit(one);
  assert.ok(chance(strong, w) > threshold([{ p: chance(strong, w), ok: false }]), 'dopo una correzione le carte chiare entrano ancora da sole');
});
test('i pesi imparano da conferme e correzioni', () => {
  const x = { art: 0.8, gap: 0.12, num: 0, name: 0 };
  const up = fit(Array.from({ length: 25 }, () => ({ x, ok: true }))), down = fit(Array.from({ length: 25 }, () => ({ x, ok: false })));
  assert.ok(chance(x, up) > chance(x) && chance(x) > chance(x, down));
  assert.ok([...up, ...down].every(Number.isFinite));
  assert.ok(down.slice(1).every((w) => w > 0), 'un indizio a favore non diventa contrario');
});
