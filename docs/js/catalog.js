import * as media from './media.js';
import { numKey } from './match.js';

export const RARITY = {
  Common: 'Comune', Uncommon: 'Non comune', Rare: 'Rara', 'Rare Holo': 'Rara holo', 'Holo Rare': 'Rara holo',
  'Double rare': 'Doppia rara', 'Ultra Rare': 'Ultra rara', 'Secret Rare': 'Segreta rara', 'Illustration rare': 'Illustrazione rara',
  'Special illustration rare': 'Illustrazione speciale rara', 'Hyper rare': 'Iper rara', 'Mega Hyper Rare': 'Mega iper rara',
  'Shiny rare': 'Cromatica rara', 'Shiny Ultra Rare': 'Cromatica ultra rara', 'Shiny rare V': 'Cromatica V', 'Shiny rare VMAX': 'Cromatica VMAX',
  'Holo Rare V': 'Rara holo V', 'Holo Rare VMAX': 'Rara holo VMAX', 'Holo Rare VSTAR': 'Rara holo V-ASTRO', 'Radiant Rare': 'Lucente',
  'Amazing Rare': 'Sorprendente', 'ACE SPEC Rare': 'ASSO TATTICO', 'Full Art Trainer': 'Allenatore full art', 'Classic Collection': 'Collezione classica',
  Promo: 'Promo', None: 'Senza rarità',
};
const TYPE = { normal: 'Normale', reverse: 'Reverse holo', holo: 'Holo', lenticular: 'Lenticolare' };
const EXTRA = {
  pokeball: 'Poké Ball', masterball: 'Master Ball', energy: 'Energia', '1st-edition': '1ª edizione', unlimited: 'Illimitata',
  shadowless: 'Shadowless', 'set-logo': 'logo del set', staff: 'Staff', 'cracked-ice': 'Cracked Ice', gold: 'oro', rainbow: 'arcobaleno',
  'player-rewards-program': 'premio giocatori', 'pokemon-center': 'Pokémon Center', '30th-anniversary': '30° anniversario',
  '1999-2000-copyright': 'copyright 1999-2000', jumbo: 'Jumbo',
};
export function variantLabel(key) {
  const [type, extra] = key.split('|');
  const e = extra ? extra.split('+').map((x) => EXTRA[x] || x.replace(/-/g, ' ')) : [];
  return [TYPE[type] || type, ...e].join(' · ');
}

export const sets = [];
export const cards = [];
export const byId = new Map();
export const info = {}; // made: giorno dell'ultimo aggiornamento del catalogo; last: espansione più recente già uscita

export async function load() {
  const res = await fetch(new URL('../data/catalog.json', import.meta.url));
  if (!res.ok) throw new Error('catalogo non disponibile');
  const raw = await res.json();
  info.made = raw.made ? new Date(`${raw.made}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  for (const s of raw.sets) {
    const set = { ...s, cards: [] };
    for (const [num, name, r, hp, v, ids, it] of s.cards) {
      const vs = raw.variants[v];
      const card = {
        id: `${s.id}-${num}`, num, key: numKey(num), name, hp, set, it: !!it, rarity: raw.rarities[r],
        variants: vs.map(([t, e], i) => ({ key: `${t}|${e}`, cm: Array.isArray(ids) ? ids[i] : ids })),
      };
      set.cards.push(card);
      cards.push(card);
      byId.set(card.id, card);
    }
    sets.push(set);
  }
  const day = new Date().toISOString().slice(0, 10);
  info.last = sets.find((s) => s.date <= day);
  // Collezione Classica 30° e Gran Festa: stesso numero dell'originale, quindi il numero non distingue.
  for (const [id, originals] of Object.entries(raw.twins)) {
    const re = byId.get(id);
    re.key = ''; re.reprint = true; re.twins = originals.map((o) => byId.get(o));
    for (const o of re.twins) (o.twins = o.twins || []).push(re);
  }
}

// Gallerie e Tesori Lucenti stanno nella cartella dell'espansione principale (swsh12.5gg -> swsh12.5).
const folder = (id) => id.replace(/^(swsh[\d.]+)(gg|tg|sv)$/, '$1');
// Vuoto se le immagini ufficiali non sono state attivate.
export const image = (card, q = 'low', lang = card.it ? 'it' : 'en') =>
  media.url(`https://assets.tcgdex.net/${lang}/${card.set.serie}/${folder(card.set.id)}/${card.num}/${q}.webp`);
export const logo = (s) => media.url(`https://assets.tcgdex.net/${s.it ? 'it' : 'en'}/${s.serie}/${s.id}/logo.webp`);
export const printed = (card) => (card.reprint ? 'ristampa' : card.set.total && /^\d/.test(card.num) ? `${card.num}/${card.set.total}` : card.num);
export const variantOf = (card, key) => card.variants.find((v) => v.key === key) || card.variants[0];
// lingua 5 = italiano nei filtri di Cardmarket
const CM_LANG = { IT: 5, EN: 1, FR: 2, DE: 3, ES: 4 };
export const cardmarketUrl = (card, v, lang = 'IT') => (v.cm
  ? `https://www.cardmarket.com/it/Pokemon/Products?idProduct=${v.cm}&language=${CM_LANG[lang] || 5}`
  : `https://www.cardmarket.com/it/Pokemon/Products/Search?searchString=${encodeURIComponent(card.name)}`);
