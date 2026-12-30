// Immagini e testi ufficiali (carte, loghi, disegni e descrizioni del Pokédex) restano spenti finché chi usa l'app non li attiva.
// Nel repository non ci sono: arrivano da TCGdex e PokeAPI, archivi non ufficiali. Ogni indirizzo di quel materiale passa da qui.
const KEY = 'official', IMG = 'godpack-img';
const read = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
let now = read();
export const asked = () => now === '1' || now === '0';
export const on = () => now === '1';
// Spegnendo si cancellano anche le copie delle immagini già salvate su questo dispositivo.
export async function set(v) {
  now = v ? '1' : '0';
  try { localStorage.setItem(KEY, now); } catch (e) { /* navigazione privata: vale fino alla chiusura */ }
  if (!v && typeof caches !== 'undefined') await caches.delete(IMG).catch(() => {});
}
export const url = (u) => (on() ? u : '');
