import test from 'node:test';
import assert from 'node:assert/strict';
import { version, recap } from '../docs/js/pile.js';
import { flaw } from '../docs/js/vision.js';

const c = (...k) => ({ variants: k.map((key) => ({ key })) });
test('versione della pila: usa quella scelta solo se la carta la ha', () => {
  assert.deepEqual(version(c('normal|', 'reverse|')), { v: 'normal|', chk: true });
  assert.deepEqual(version(c('normal|', 'reverse|'), 'reverse'), { v: 'reverse|', chk: false });
  assert.deepEqual(version(c('holo|'), 'reverse'), { v: 'holo|', chk: false });
  assert.deepEqual(version(c('normal|', 'reverse|', 'reverse|pokeball'), 'reverse'), { v: 'reverse|', chk: true });
  assert.deepEqual(version(c('normal|', 'reverse|'), 'holo'), { v: 'normal|', chk: true });
});
test('riepilogo: nuove, doppioni, più preziosa e set', () => {
  const s = { name: 'S' }; s.cards = ['a', 'b', 'c', 'd'].map((id) => ({ id, set: s }));
  const r = recap([{ cid: 'a', price: 1 }, { cid: 'a', price: 1 }, { cid: 'b', price: 5 }, { cid: 'c', price: 0 }], new Map([['a', 2], ['b', 3], ['c', 1]]), (id) => s.cards.find((x) => x.id === id));
  assert.equal(r.n, 4); assert.equal(r.worth, 7); assert.equal(r.fresh, 2); assert.equal(r.doubles, 2); assert.equal(r.best.cid, 'b');
  assert.deepEqual(r.sets.map((x) => [x.up, x.n, x.all]), [[2, 3, 4]]);
  assert.equal(recap([], new Map(), () => null).best, null);
});

// Una carta finta: righe e testo netti, poi la stessa sfocata o con un riflesso.
function fake(blur, glare) {
  const w = 450, h = 628, g = new Float32Array(w * h), d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = ((x >> 3) * 7 + (y >> 4) * 13) % 5 > 2 ? 190 : 60;
  for (let n = 0; n < blur; n++) { const o = g.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let s = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) s += o[(y + j) * w + x + i]; g[y * w + x] = s / 9; } }
  for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, v = glare && Math.hypot(x - 200, y - 200) < 90 ? 255 : g[i]; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  return { w, h, d };
}
test('foto venuta male: sfocata o con un riflesso, altrimenti nulla', () => {
  assert.equal(flaw(fake(0), fake(0)), ''); assert.equal(flaw(fake(12), fake(0)), 'blur'); assert.equal(flaw(fake(0, true), fake(0)), 'glare'); assert.equal(flaw(fake(0, true)), '');
});
