// La pila che stai scansionando: come sono le carte e che cosa ne è uscito. Solo calcoli.
export const VERSIONS = { '': 'Decidi dopo', normal: 'Normali', reverse: 'Reverse', holo: 'Holo' };

// Versione da dare a una carta di questa pila. chk: resta da verificare, perché la carta ne ha più d'una.
export function version(card, want = '') {
  const l = card.variants, hit = want && l.filter((v) => v.key.split('|')[0] === want);
  if (hit && hit.length) return { v: hit[0].key, chk: hit.length > 1 }; // es. più reverse: Poké Ball, Master Ball
  return { v: l[0].key, chk: l.length > 1 };
}

// log: una voce per ogni copia aggiunta [{ cid, price }]; own: quante copie hai adesso di ogni carta; card: da id a carta.
export function recap(log, own, card) {
  const now = new Map(), sets = new Map();
  for (const x of log) now.set(x.cid, (now.get(x.cid) || 0) + 1);
  const first = (cid) => (own.get(cid) || 0) <= now.get(cid); // tutte le copie che hai sono di questa scansione
  let fresh = 0;
  for (const cid of now.keys()) {
    if (!first(cid)) continue;
    fresh++;
    const s = card(cid).set;
    sets.set(s, (sets.get(s) || 0) + 1);
  }
  const best = log.reduce((a, x) => (x.price > (a ? a.price : 0) ? x : a), null);
  const have = (s) => s.cards.filter((c) => own.get(c.id)).length;
  return {
    n: log.length, worth: log.reduce((t, x) => t + x.price, 0), fresh, doubles: log.length - fresh, best,
    sets: [...sets].map(([set, up]) => { const n = have(set); return { set, up, n, all: set.cards.length }; }).sort((a, b) => b.up - a.up || b.n / b.all - a.n / a.all).slice(0, 3),
  };
}
