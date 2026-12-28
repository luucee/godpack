import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cl from '../docs/js/classi.js';

const json = (f) => JSON.parse(readFileSync(new URL(`../docs/data/${f}`, import.meta.url)));
const raw = json('catalog.json'), data = json('classi.json');
const sets = raw.sets.map((s) => { const set = { ...s }; set.cards = s.cards.map(([num, name]) => ({ id: `${s.id}-${num}`, num, name, set })); return set; });
const byId = new Map(sets.flatMap((s) => s.cards.map((c) => [c.id, c])));
cl.prepare(sets, data);
const of = (id) => { assert.ok(byId.has(id), id); return cl.of(byId.get(id)); };

test('ogni classe ha nome, spiegazione e carte, e nessun indice cade fuori dal catalogo', () => {
  assert.deepEqual(Object.keys(data).filter((k) => !cl.INFO[k]), []);
  for (const k of cl.KEYS) {
    assert.ok(cl.INFO[k].name && cl.INFO[k].text, k);
    assert.equal(cl.cards(k).length, Object.values(data[k]).flat().length, k);
    assert.ok(cl.cards(k).length > 0, k);
  }
});
test('cromatiche: singole stampe, non tutte le versioni della stessa carta', () => {
  for (const id of ['swsh5-179', 'swsh7-226', 'bw8-136', 'hgss1-123', 'xyp-XY109', 'swsh3.5-79', 'swshp-SWSH099', 'cel25-25', 'smp-SM122', 'neo4-107', 'ex12-90']) assert.ok(of(id).includes('shiny'), id);
  for (const id of ['swsh3.5-74', 'base1-4', 'swsh7-215', 'cel25-11', 'sma-SV91', 'swsh4.5-73']) assert.ok(!of(id).includes('shiny'), id);
});
test('arte alternativa, arcobaleno e oro non si confondono', () => {
  const col = (id) => of(id).filter((k) => ['alt', 'rainbow', 'gold'].includes(k));
  assert.deepEqual(col('swsh7-215'), ['alt']);
  assert.deepEqual(col('swsh7-214'), ['rainbow']);
  assert.deepEqual(col('swsh8-270'), ['alt']);
  assert.deepEqual(col('sm9-192'), ['gold']);
  assert.deepEqual(col('sm12-241'), []);
  assert.equal(cl.cards('alt').filter((c) => cl.has(c, 'rainbow')).length, 0);
  assert.equal(cl.cards('gold').filter((c) => cl.has(c, 'rainbow')).length, 0);
});
test('i Pokémon Shining, Stella e Lucenti sono anche cromatici', () => {
  for (const k of ['shining', 'star', 'radiant']) for (const c of cl.cards(k)) assert.ok(cl.has(c, 'shiny'), `${k} ${c.id}`);
});
test('le segrete superano il totale stampato', () => { for (const c of cl.cards('secret')) assert.ok(+c.num > c.set.total, c.id); });
