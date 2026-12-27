// Sincronizzazione facoltativa dell'iPhone con un repository scelto da te. Senza collegamento non esce nulla dal telefono.
import * as gh from './github.js';
import * as store from './store.js';

const KEY = 'sync';
let cfg = null, gather = null, onState = () => {}, timer, running = null, again = false;
export const state = { busy: false, text: '', error: '', other: null };
try { cfg = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* non collegato */ }
export const config = () => cfg;
const save = (c) => { cfg = c; if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY); };
export function device() {
  let d = localStorage.getItem('device');
  if (!d) { d = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); localStorage.setItem('device', d); }
  return d;
}
const set = (o) => { Object.assign(state, o); onState(); };

// collect() -> { data, photos: [id] }
export function setup(collect, change) {
  gather = collect; onState = change;
  store.watch((name) => { if (['items', 'wish', 'photos', 'days'].includes(name)) later(); });
}
export function later(ms = 8000) {
  if (!cfg) return;
  clearTimeout(timer);
  timer = setTimeout(() => { run().catch(() => {}); }, ms);
}
export async function connect(repo, token, photos) { // controlla senza ancora scrivere nulla
  const c = { repo, token, photos }, i = await gh.info(c), { data } = await gh.open(c);
  return { cfg: { ...c, repo: i.repo, private: i.private }, remote: data };
}
export function accept(c, force = false) { save(c); set({ error: '', other: null }); return run(force); }
export function setPhotos(on) { save({ ...cfg, photos: on }); later(500); }
export function disconnect() { clearTimeout(timer); save(null); set({ text: '', error: '', other: null }); }

export async function run(force = false) {
  if (!cfg) return;
  if (running) { again = true; return running; }
  if (!navigator.onLine) { set({ error: '', text: 'Sei offline: invio quando torna la connessione' }); return; }
  clearTimeout(timer);
  const mine = cfg;
  running = (async () => {
    set({ busy: true, error: '', other: null, text: 'Controllo le novità…' });
    try {
      const { data, photos } = await gather();
      await gh.push(mine, { ...data, device: device(), saved: new Date().toISOString() }, {
        ids: mine.photos ? photos : null, force,
        load: async (id) => { const p = await store.get('photos', id); return p && p.full; },
        step: (n, all) => { if (all) set({ text: `Invio le foto: ${n} di ${all}` }); },
      });
      if (cfg === mine) save({ ...mine, last: Date.now() });
      set({ busy: false, text: '' });
    } catch (e) { set({ busy: false, text: '', error: e instanceof gh.SyncError ? e.message : 'Sincronizzazione non riuscita.', other: e.other || null }); throw e; }
  })();
  try { await running; } finally { running = null; if (again) { again = false; later(1500); } }
}
// Scarica dal repository la collezione e le foto (telefono nuovo o app reinstallata).
export async function download(c, step) {
  const { data, head, photo } = await gh.open(c);
  if (!data) throw new gh.SyncError('Il repository non contiene ancora una collezione.');
  const ids = data.items.map((i) => i.photo).filter((id) => id && head.files.has(`foto/${id}.jpg`));
  return { data, ids, photo, step };
}
