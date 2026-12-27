// La storia di un'espansione, ricavata solo dai dati del catalogo: nessun testo inventato.
const day = (d) => new Date(`${d}T12:00:00`);
export const longDate = (d) => day(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const many = (n, one, more) => `${n.toLocaleString('it-IT')} ${n === 1 ? one : more}`;

// Promo, kit e raccolte di fast food hanno date indicative: non contano per dire chi è arrivato per primo.
const SIDE = new Set(['tk', 'pop', 'mc', 'misc']);
export const isMain = (s) => !SIDE.has(s.serie) && !/promo/i.test(s.name) && s.cards.length > 15;

const KINDS = [
  ['Pokémon-ex', (c, s) => / ex$/.test(c.name)],
  ['Pokémon LIV.X', (c) => c.rarity === 'Rare Holo LV.X'],
  ['Pokémon LEGGENDA', (c) => /(LEGGENDA|LEGEND)$/.test(c.name)],
  ['Pokémon-EX', (c, s) => s.date > '2011' && /[ -]EX$/.test(c.name)],
  ['MegaEvoluzioni', (c, s) => s.date > '2013' && /^M(ega)? .+[ -]EX$/.test(c.name)],
  ['Pokémon TURBO', (c) => /(TURBO|BREAK)$/.test(c.name) && c.hp > 0],
  ['Pokémon-GX', (c, s) => s.date > '2017' && /[ -]GX$/.test(c.name)],
  ['Pokémon-V', (c, s) => s.date > '2019' && / V$|-V$/.test(c.name) && c.hp > 0],
  ['Pokémon-VMAX', (c) => / VMAX$|-VMAX$/.test(c.name)],
  ['Pokémon V-ASTRO', (c) => /(V[ -]ASTRO|VSTAR)$/.test(c.name)],
  ['Pokémon Lucenti', (c) => c.rarity === 'Radiant Rare'],
  ['rarità Sorprendente', (c) => c.rarity === 'Amazing Rare'],
  ['Illustrazioni rare', (c) => c.rarity === 'Illustration rare'],
  ['Illustrazioni rare speciali', (c) => c.rarity === 'Special illustration rare'],
];

let debut = null;
// extra: { artist(card), dex(card) }
export function prepare(sets, extra) {
  const main = sets.filter(isMain).sort((a, b) => (a.date < b.date ? -1 : 1));
  debut = { kind: new Map(), dex: new Map(), artist: new Map(), order: new Map() };
  main.forEach((s, i) => debut.order.set(s, i));
  for (const s of main) for (const c of s.cards) {
    for (const [name, test] of KINDS) if (!debut.kind.has(name) && test(c, s)) debut.kind.set(name, s);
    for (const d of extra.dex(c)) if (!debut.dex.has(d)) debut.dex.set(d, s);
    const a = extra.artist(c);
    if (a && !debut.artist.has(a)) debut.artist.set(a, s);
  }
  debut.main = main;
}
export const firstOf = (dex) => debut.dex.get(dex);

export function story(s, extra) {
  const secret = s.total && s.cards.length > s.total ? s.cards.filter((c) => /^\d+$/.test(c.num) && +c.num > s.total).length : 0;
  const count = new Map();
  for (const c of s.cards) { const a = extra.artist(c); if (a) count.set(a, (count.get(a) || 0) + 1); }
  const artists = [...count].sort((a, b) => b[1] - a[1]);
  const out = { secret, artists, text: [], kinds: [], pokemon: [], newArtists: [], before: null, after: null };
  const age = (Date.now() - day(s.date)) / 864e5;
  out.text.push(`${age < 0 ? 'Esce' : 'È uscita'} il ${longDate(s.date)}${s.serieName && s.serieName !== s.name ? `, nella serie ${s.serieName}` : ''}. Il catalogo ne conta ${many(s.cards.length, 'carta', 'carte')}${secret ? `, di cui ${many(secret, 'segreta', 'segrete')}: hanno un numero oltre ${s.total}` : ''}.`);
  if (!s.it) out.text.push('Nel catalogo non risultano carte in italiano di questa espansione.');
  const i = debut.order.get(s);
  if (i !== undefined) {
    out.before = debut.main[i - 1] || null; out.after = debut.main[i + 1] || null;
    if (out.before) { const gap = Math.round((day(s.date) - day(out.before.date)) / 864e5); if (gap > 0) out.text.push(`Arriva ${many(gap, 'giorno', 'giorni')} dopo ${out.before.name}.`); }
    const mine = (m) => [...m].filter(([, x]) => x === s).map(([k]) => k);
    out.kinds = mine(debut.kind); out.pokemon = i ? mine(debut.dex) : []; out.newArtists = i ? mine(debut.artist) : [];
    if (!i) out.text.push('È la prima espansione del catalogo: qui comincia tutto.');
  }
  return out;
}
