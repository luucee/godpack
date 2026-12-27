// IndexedDB: tutto resta sul telefono.
let db;
const wrap = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function open() {
  const r = indexedDB.open('godpack', 2);
  r.onupgradeneeded = () => {
    // Aggiunge solo ciò che manca: chi ha già una collezione la ritrova intatta.
    const keys = { items: 'id', prices: 'cm', days: 'd', wish: 'cid', photos: 'id', scans: 'id' };
    for (const [n, keyPath] of Object.entries(keys)) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath });
  };
  db = await wrap(r);
  db.onversionchange = () => db.close();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
const st = (name, mode) => db.transaction(name, mode).objectStore(name);
export const all = (name) => wrap(st(name, 'readonly').getAll());
export const get = (name, k) => wrap(st(name, 'readonly').get(k));
export const keys = (name) => wrap(st(name, 'readonly').getAllKeys());
let onWrite = () => {};
export function watch(f) { onWrite = f; } // avvisa la sincronizzazione che qualcosa è cambiato
export const put = (name, v) => wrap(st(name, 'readwrite').put(v)).then((x) => { onWrite(name); return x; });
export const del = (name, k) => wrap(st(name, 'readwrite').delete(k)).then((x) => { onWrite(name); return x; });

// Ripristino atomico: se un dato non è valido la collezione attuale resta intatta.
export function replaceAll(data) {
  const names = ['items', 'prices', 'days', 'wish', 'scans'];
  return new Promise((ok, no) => {
    const t = db.transaction(names, 'readwrite');
    t.oncomplete = () => { onWrite('items'); ok(); };
    t.onabort = t.onerror = () => no(t.error || new Error('ripristino annullato'));
    try {
      for (const n of names) {
        t.objectStore(n).clear();
        for (const v of data[n] || []) t.objectStore(n).put(v);
      }
    } catch (e) { t.abort(); no(e); }
  });
}
