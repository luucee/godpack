// I dati si aggiornano da soli (tools/aggiorna.py): qui si controlla che i file parlino tutti dello stesso catalogo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ERAS } from '../docs/pc/arte.js';

const raw = (f) => readFileSync(new URL(`../docs/data/${f}`, import.meta.url)), load = (f) => JSON.parse(raw(f));
const cat = load('catalog.json'), ids = cat.sets.flatMap((s) => s.cards.map((c) => `${s.id}-${c[0]}`)), all = new Set(ids);

test('catalogo: carte uniche, rarità, versioni e ristampe esistenti', () => {
  assert.equal(all.size, ids.length); assert.ok(ids.length >= 21437);
  for (const s of cat.sets) for (const [num, name, r, , v, cm] of s.cards) {
    assert.ok(num && name && cat.rarities[r] && cat.variants[v], `${s.id}-${num}`);
    if (Array.isArray(cm)) assert.equal(cm.length, cat.variants[v].length, `${s.id}-${num}`);
  }
  for (const [a, l] of Object.entries(cat.twins)) for (const i of [a, ...l]) assert.ok(all.has(i), i);
});
test('impronte: una riga per carta, in ordine', () => {
  const b = raw('art.bin'), h = new DataView(b.buffer, b.byteOffset, b.length), n = h.getUint32(4, true), have = h.getUint32(8, true), dim = h.getUint32(12, true), out = h.getUint32(16, true);
  assert.equal(n, ids.length); assert.ok(have > n * 0.94);
  let k = 0; for (let i = 0; i < n; i++) { const r = h.getUint16(28 + i * 2, true); if (r !== 65535) assert.equal(r, k++); }
  assert.equal(k, have); assert.equal(b.length, 28 + n * 2 + ((n * 2) % 4) + dim * 4 + dim * out * 2 + have * out);
});
test('colori, illustratori e classi seguono il catalogo', () => {
  assert.equal(raw('colori.bin').length, ids.length * 16);
  const x = load('extra.json'), size = new Map(cat.sets.map((s) => [s.id, s.cards.length]));
  for (const s of cat.sets) { assert.equal(x.sets[s.id].length, s.cards.length, s.id); for (const r of x.sets[s.id].flatMap((q) => [q].flat()[0])) assert.ok(r === -1 || x.names[r]); }
  for (const [k, v] of Object.entries(load('classi.json'))) for (const [s, l] of Object.entries(v)) assert.ok(l.every((i, j) => i < size.get(s) && (!j || i > l[j - 1])), `${k} ${s}`);
});
test('ogni serie ha un nome', () => { for (const s of cat.sets) assert.ok(s.serieName || ERAS[s.serie], s.id); });
