// Va cambiata insieme al nome della cache in sw.js (lo controlla test/version.test.mjs).
export const VERSION = '1.11.0', DATE = '30 dicembre 2026';
// Versione pubblicata adesso, letta senza passare da nessuna copia salvata.
export async function newest() {
  const r = await fetch(new URL('version.js?fresh', import.meta.url), { cache: 'no-store' });
  if (!r.ok) throw new Error(`${r.status}`);
  const m = /VERSION = '([\d.]+)'/.exec(await r.text());
  if (!m) throw new Error('versione non leggibile');
  return m[1];
}
