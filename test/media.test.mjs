// Le immagini e i testi ufficiali restano spenti finché l'utente non li attiva.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const kept = new Map(), dropped = [];
globalThis.localStorage = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)) };
globalThis.caches = { delete: async (k) => { dropped.push(k); return true; } };
let asked = 0;
globalThis.fetch = async () => { asked++; return { ok: true, json: async () => ({ flavor_text_entries: [{ language: { name: 'it' }, version: { name: 'red' }, flavor_text: 'Prova' }] }) }; };
const media = await import('../docs/js/media.js'), { image, logo } = await import('../docs/js/catalog.js'), { artwork, flavor } = await import('../docs/js/dettagli.js');
const set = { id: 'base1', serie: 'base', it: true }, card = { num: '4', it: true, set };
const links = () => [image(card), image(card, 'high', 'en'), logo(set), artwork(6)];

test('prima della scelta nessun indirizzo e nessuna lettura', async () => {
  assert.equal(media.asked(), false);
  assert.deepEqual(links(), ['', '', '', '']);
  assert.deepEqual(await flavor(6, {}), []);
  assert.equal(asked, 0);
});
test('attivando compaiono, spegnendo spariscono anche le copie salvate', async () => {
  await media.set(true);
  assert.ok(media.asked() && links().every((u) => u.startsWith('https://')));
  assert.equal((await flavor(6, {})).length, 1);
  assert.deepEqual(dropped, []);
  await media.set(false);
  assert.ok(media.asked() && links().every((u) => u === ''));
  assert.deepEqual(await flavor(6, {}), []);
  assert.deepEqual(dropped, ['godpack-img']);
});
test('nessun altro file compone indirizzi di materiale ufficiale', () => {
  for (const d of ['docs/js/', 'docs/pc/']) for (const f of readdirSync(d).filter((x) => x.endsWith('.js'))) {
    const n = readFileSync(d + f, 'utf8').split('\n').filter((l) => /assets\.tcgdex\.net|githubusercontent\.com\/PokeAPI/.test(l) && !/media\.url\(/.test(l) && !/^\s*const d = await json\(/.test(l));
    assert.deepEqual(n, [], d + f);
  }
});
