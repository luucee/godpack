// IndexedDB: tutto resta sul telefono.
let db;
const wrap = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function open() {
  const r = indexedDB.open('godpack', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('items', { keyPath: 'id' });
    r.result.createObjectStore('prices', { keyPath: 'cm' });
    r.result.createObjectStore('days', { keyPath: 'd' });
    r.result.createObjectStore('wish', { keyPath: 'cid' });
  };
  db = await wrap(r);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
const st = (name, mode) => db.transaction(name, mode).objectStore(name);
export const all = (name) => wrap(st(name, 'readonly').getAll());
export const put = (name, v) => wrap(st(name, 'readwrite').put(v));
export const del = (name, k) => wrap(st(name, 'readwrite').delete(k));

// Ripristino atomico: se un dato non è valido la collezione attuale resta intatta.
export function replaceAll(data) {
  const names = ['items', 'prices', 'days', 'wish'];
  return new Promise((ok, no) => {
    const t = db.transaction(names, 'readwrite');
    t.oncomplete = () => ok();
    t.onabort = t.onerror = () => no(t.error || new Error('ripristino annullato'));
    try {
      for (const n of names) {
        t.objectStore(n).clear();
        for (const v of data[n] || []) t.objectStore(n).put(v);
      }
    } catch (e) { t.abort(); no(e); }
  });
}
