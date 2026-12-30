// Metodo congiunto: il disegno trova la carta fra tutte, il testo decide solo fra quelle che si somigliano.
import * as art from './art.js';
import * as ocr from './ocr.js';
import { rank, isSure, numberFit } from './match.js';
import { cards } from './catalog.js';
import { score } from './trust.js';

export const T = { good: 0.62, low: 0.42, gap: 0.1, alone: 0.14 };
const shrink = (q, z) => { const x = q.reduce((s, p) => s + p.x, 0) / 4, y = q.reduce((s, p) => s + p.y, 0) / 4; return q.map((p) => ({ x: x + (p.x - x) * z, y: y + (p.y - y) * z })); };
const at = new Map();
const indexOf = (c) => { if (!at.size) cards.forEach((x, i) => at.set(x, i)); return at.get(c); };

const dot = (a, b) => { let s = 0; for (let j = 0; j < a.length; j++) s += a[j] * b[j]; return s; };
const unit = (a) => { const n = Math.sqrt(dot(a, a)) || 1; return a.map((v) => v / n); };
// Una sessione per ogni carta inquadrata: accumula indizi fotogramma dopo fotogramma.
export function session() {
  let mean = null, held = null, heldTop = -1, lead = -1, swap = 0, strong = 0, frames = 0, inset = 0, reads = 0, reading = false, name = '', bottom = '';
  const s = {
    get frames() { return frames; }, get reads() { return reads; }, get reading() { return reading; },
    // Aggiunge un fotogramma; restituisce la somiglianza migliore.
    look(im, quad) {
      const a = art.see(im, quad), ta = art.nearest(a, 1)[0], tryIn = frames < 3 || inset > 0;
      let E = a, best = ta;
      if (tryIn) { // in bustina il contorno comprende il suo margine
        const b = art.see(im, shrink(quad, 0.945)), tb = art.nearest(b, 1)[0];
        if (tb.s > ta.s) { E = b; best = tb; inset++; } else inset--;
      }
      // Somiglia bene a un'altra carta e poco a quella di prima: l'hai cambiata, non va mescolata.
      if (mean && best.s > 0.62 && best.i !== lead && dot(unit(mean), E) < 0.6 && best.s <= strong + 0.2) { swap++; return best.s; }
      swap = 0;
      if (best.s > strong - 0.1) lead = best.i;
      // Un fotogramma molto più convincente dei precedenti (contorno finalmente giusto) riparte da capo.
      if (!mean || best.s > strong + 0.2) { mean = Float32Array.from(E); strong = best.s; } else if (best.s < strong - 0.25) return best.s; else for (let j = 0; j < E.length; j++) mean[j] = mean[j] * 0.75 + E[j];
      frames++;
      return best.s;
    },
    top(k = 12) {
      return art.nearest(unit(mean), k);
    },
    is(im, quad, card) { // somiglianza con una carta precisa; null se nel catalogo manca la sua immagine
      const i = indexOf(card);
      if (!art.known(i)) return null;
      return Math.max(art.likeness(art.see(im, quad), i), art.likeness(art.see(im, shrink(quad, 0.945)), i));
    },
    // Ricorda l'aspetto della carta davanti alla fotocamera, per capire quando la cambi (vale anche se l'hai scelta a mano).
    lock() { held = mean && unit(mean); heldTop = held ? art.nearest(held, 1)[0].i : -1; },
    get swapped() { return swap > 1; }, // davanti alla fotocamera c'è già un'altra carta
    get locked() { return !!held; },
    same: (im, quad) => { const m = held || (mean && unit(mean)); return !m || dot(m, art.see(im, quad)) > 0.6; },
    other(im, quad) { // non è più la carta di prima
      const E = art.see(im, quad), a = dot(held, E);
      if (a < 0.4 || a > 0.72) return a < 0.4;
      const t = art.nearest(E, 1)[0];
      return t.i !== heldTop && t.s > 0.62;
    },
    aspect: () => mean && unit(mean),
    alike: (look) => (mean && look ? dot(unit(mean), look) : 0),
    get best() { return strong; }, // somiglianza più alta vista finora
    async read(card) { // card: ritaglio grande e nitido
      reading = true;
      try {
        const r = await ocr.read(card);
        name += `\n${r.name}`; bottom += `\n${r.bottom}`;
        if (reads) { if (!numbers(bottom)) bottom += `\n${await ocr.readNumberAgain(card)}`; else name += `\n${await ocr.readNameAgain(card)}`; }
        reads++;
      } finally { reading = false; card.width = 0; }
    },
    verdict: () => decide(mean ? s.top() : [], { name, bottom }, reads),
  };
  return s;
}
const numbers = (t) => /\d\s?\/\s?\d{2}/.test(t);

const round = (v) => Math.round(v * 1000) / 1000;
// sure: la carta riconosciuta, oppure null; list: le possibili, dalla più probabile;
// clues: gli indizi a favore della prima; p: la probabilità che ne ricava trust.js.
export function decide(top, read, reads) {
  const near = top.map((t) => ({ card: cards[t.i], art: t.s, num: 0 })), best = near[0];
  const text = reads ? rank(cards, read, 20, 0.5) : [], inText = new Map(text.map((t) => [t.card, t]));
  const out = (sure, found) => {
    const list = withTwins(found).slice(0, 6), c = found[0];
    if (!c) return { sure: null, list, clues: null, p: 0 };
    const me = near.find((r) => r.card === c), rest = near.filter((r) => r.card !== c)[0], known = art.known(indexOf(c)), t = inText.get(c);
    const clues = { art: known ? round(me ? me.art : 0) : null, gap: known && me && rest ? round(me.art - rest.art) : 0, num: reads ? round(Math.min(1, numberFit(c, read.bottom))) : 0, name: t && t.named ? 1 : 0 };
    // Fra originale e ristampa decide sempre chi ha la carta in mano.
    return { sure: sure && !sure.twins ? sure : null, list, clues, p: c.twins ? Math.min(0.5, score(clues)) : score(clues) };
  };
  if (best && best.art >= T.low) {
    const rivals = near.filter((r) => best.art - r.art < T.gap);
    if (best.art >= T.good && (near.length === 1 || best.art - near[1].art >= T.alone)) return out(best.card, [best.card]);
    if (reads) {
      for (const r of rivals) { r.num = numberFit(r.card, read.bottom); const t = inText.get(r.card); r.total = r.num + (t && t.named ? 0.5 : 0) + 2 * (r.art - best.art); }
      rivals.sort((a, b) => b.total - a.total);
      const [a, b] = rivals;
      // Disegno poco somigliante: la carta vera potrebbe non avere impronta, quindi pretende numero esatto e nome.
      const firm = best.art >= T.good ? a.num >= 0.62 : a.num >= 1 && inText.get(a.card)?.named;
      if (firm && (!b || a.total - b.total >= 0.3)) return out(a.card, rivals.map((r) => r.card));
      // Disegno e testo indicano la stessa carta fuori dal gruppo di testa.
      const t = text[0];
      if (t && isSure(text) && near.some((r) => r.card === t.card)) return out(t.card, uniq([t.card, ...rivals.map((r) => r.card)]));
      return out(null, uniq([...rivals.map((r) => r.card), ...text.slice(0, 2).map((r) => r.card)]));
    }
    return out(null, rivals.map((r) => r.card));
  }
  // Disegno non riconosciuto: carta senza immagine nel catalogo, vale il testo.
  const t = text[0];
  if (t && isSure(text) && !(art.known(indexOf(t.card)) && !near.some((r) => r.card === t.card))) return out(t.card, text.map((r) => r.card));
  return out(null, uniq([...text.slice(0, 4).map((r) => r.card), ...near.slice(0, 2).map((r) => r.card)]));
}
const uniq = (l) => [...new Set(l)];
const withTwins = (l) => uniq(l.flatMap((c) => (c.twins ? [c, ...c.twins] : [c])));
