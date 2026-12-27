import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRepo, info, open, push, base64 } from '../docs/js/github.js';
import { fakeGitHub } from './fake-github.mjs';

const cfg = { repo: 'tizio/collezione', token: 'segreto' };
const data = (n, o = {}) => ({ app: 'godpack', device: 'A', saved: String(Math.random()), items: Array.from({ length: n }, (_, i) => ({ id: `i${i}`, photo: `f${i}`, name: 'Pokémon é' })), ...o });
const ids = (n) => Array.from({ length: n }, (_, i) => `f${i}`);
const load = async (id) => new TextEncoder().encode(`foto ${id}`).buffer;
const use = (o) => { const g = fakeGitHub(o); globalThis.fetch = g.fetch; return g; };

test('riconosce il repository comunque sia scritto', () => {
  for (const t of ['tizio/collezione', 'https://github.com/tizio/collezione', ' github.com/tizio/collezione.git ', 'https://www.github.com/tizio/collezione/']) assert.equal(parseRepo(t), 'tizio/collezione');
  for (const t of ['', 'tizio', 'tizio/..', 'https://esempio.it/a/b', 'a/b/c', 'tizio/col lezione']) assert.equal(parseRepo(t), '', t);
});
test('repository vuoto: crea i dati e tutte le foto', async () => {
  const g = use();
  assert.deepEqual(await push(cfg, data(20), { ids: ids(20), load }), { changed: false, photos: 20, removed: 0 });
  assert.equal([...g.files().keys()].length, 21);
  assert.equal(String(g.read('foto/f7.jpg')), 'foto f7');
  const { data: d, photo } = await open(cfg);
  assert.equal(d.items[3].name, 'Pokémon é');
  assert.equal(await (await photo('f3')).text(), 'foto f3');
  assert.equal(await photo('nessuna'), null);
});
test('senza novità non scrive nulla', async () => {
  const g = use();
  await push(cfg, data(3), { ids: ids(3), load });
  const n = g.log.length;
  await push(cfg, data(3), { ids: ids(3), load });
  assert.equal(g.log.length, n);
});
test('toglie le foto delle carte rimosse, ma non se l’invio delle foto è spento', async () => {
  const g = use();
  await push(cfg, data(5), { ids: ids(5), load });
  await push(cfg, data(4), { ids: null, load });
  assert.equal([...g.files().keys()].length, 6);
  await push(cfg, data(2), { ids: ids(2), load });
  assert.deepEqual([...g.files().keys()].sort(), ['foto/f0.jpg', 'foto/f1.jpg', 'godpack.json']);
});
test('non sovrascrive un altro dispositivo né svuota per sbaglio', async () => {
  const g = use();
  await push(cfg, data(5), { ids: [], load });
  const before = String(g.read('godpack.json'));
  await assert.rejects(push(cfg, data(1, { device: 'B' }), { ids: [], load }), (e) => e.other.items.length === 5);
  await assert.rejects(push(cfg, data(0), { ids: [], load }), /vuota/);
  assert.equal(String(g.read('godpack.json')), before);
  await push(cfg, data(1, { device: 'B' }), { ids: [], load, force: true });
  assert.equal(JSON.parse(g.read('godpack.json')).device, 'B');
});
test('se cade la connessione riprende da dove era arrivato', async () => {
  const g = use();
  await push(cfg, data(1), { ids: [], load });
  g.breakAfter(18);
  await assert.rejects(push(cfg, data(20), { ids: ids(20), load }), /connessione/);
  const got = [...g.files().keys()].length;
  assert.ok(got > 1 && got < 21, String(got));
  g.breakAfter(Infinity);
  const n = g.log.filter((l) => l.endsWith('/git/blobs')).length;
  await push(cfg, data(20), { ids: ids(20), load });
  assert.equal([...g.files().keys()].length, 21);
  assert.equal(g.log.filter((l) => l.endsWith('/git/blobs')).length - n, 21 - got);
});
test('errori spiegati in italiano', async () => {
  use();
  await assert.rejects(info({ ...cfg, token: 'x' }), /scaduto/);
  await assert.rejects(info({ repo: 'tizio/altro', token: 'segreto' }), /non trovato/);
  use({ canWrite: false });
  await assert.rejects(push(cfg, data(1), { ids: [], load }), /Read and write/);
});
test('un repository pubblico si legge senza token', async () => {
  use({ isPrivate: false });
  await push(cfg, data(2), { ids: ids(2), load });
  assert.equal((await open({ repo: cfg.repo })).data.items.length, 2);
});
test('base64 anche per file grandi', () => { const b = new Uint8Array(200000).map((_, i) => i % 251); assert.equal(base64(b.buffer), Buffer.from(b).toString('base64')); });
