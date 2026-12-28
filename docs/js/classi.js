// Classi trasversali: gruppi di carte che attraversano le espansioni. Una carta può averne più d'una.
// I dati (data/classi.json) sono generati da tools/build_classes.py; qui ci sono nomi e spiegazioni.
export const GROUPS = [
  ['Colore', {
    shiny: ['Cromatiche', 'Pokémon con i colori alternativi, gli «shiny» dei videogiochi. Comprende Shining, Stella e Lucenti, che sono sempre cromatici.'],
    gold: ['Dorate', 'Carte stampate in oro: le segrete dorate da Sole e Luna in poi e le iper rare di oggi.'],
    rainbow: ['Arcobaleno', 'Segrete con l’illustrazione in tinte arcobaleno, da Sole e Luna a Spada e Scudo.'],
  }],
  ['Illustrazione', {
    full: ['Full art', 'L’illustrazione occupa tutta la carta, da Nero e Bianco in poi.'],
    alt: ['Arte alternativa', 'Seconda illustrazione a tutta carta, di solito una scena, soprattutto di Pokémon-GX ALLEATI, V e VMAX.'],
    air: ['Illustrazione rara', 'Da Scarlatto e Violetto: scene a tutta carta di Pokémon senza regole speciali.'],
    asir: ['Illustrazione speciale rara', 'Da Scarlatto e Violetto: le scene a tutta carta dei Pokémon-ex e degli Allenatori.'],
    gallery: ['Gallerie', 'Raccolte dentro un’espansione con numerazione propria: TG, GG e Radiant Collection (RC).'],
  }],
  ['Rare speciali', {
    shining: ['Shining', 'Pokémon cromatici «Shining»: Neo, poi Leggende Iridescenti.'],
    star: ['Stella ☆', 'Pokémon Stella delle serie EX: cromatici, fra le carte più ricercate.'],
    lvx: ['LV.X', 'Livello massimo, da Diamante e Perla a Platino.'],
    prime: ['Prime', 'Primi piani con cornice riflettente, da HeartGold e SoulSilver.'],
    legend: ['LEGGENDA', 'Un disegno diviso su due carte, da HeartGold e SoulSilver.'],
    break: ['TURBO', 'Pokémon TURBO, dorati e stampati in orizzontale, da XY.'],
    prism: ['Prisma ◇', 'Carte Stella Prisma: una sola per nome nel mazzo.'],
    amazing: ['Sorprendenti', 'Rare sorprendenti: schizzi di colore oltre la cornice, da Spada e Scudo.'],
    radiant: ['Lucenti', 'Pokémon Lucenti: cromatici, uno solo per mazzo, da Spada e Scudo.'],
    ace: ['ASSO TATTICO', 'Una sola carta ASSO TATTICO per mazzo.'],
  }],
  ['Con regole speciali', {
    ex1: ['ex (2003-2007)', 'I primi Pokémon-ex, delle serie EX.'],
    EX: ['EX', 'Pokémon-EX, da Nero e Bianco a XY.'],
    mega: ['Mega', 'Megaevoluzioni di XY e di oggi.'],
    primal: ['Archeorisveglio', 'ArcheoKyogre e ArcheoGroudon.'],
    gx: ['GX', 'Pokémon-GX, da Sole e Luna.'],
    tag: ['ALLEATI', 'Due o tre Pokémon-GX sulla stessa carta.'],
    v: ['V', 'Pokémon-V, da Spada e Scudo.'],
    vmax: ['VMAX', 'Pokémon Dynamax e Gigamax.'],
    vstar: ['V-ASTRO', 'Pokémon V-ASTRO.'],
    union: ['V-UNIONE', 'Un Pokémon composto da quattro carte.'],
    ex2: ['ex (dal 2023)', 'Pokémon-ex, da Scarlatto e Violetto.'],
    tera: ['Teracristal', 'Pokémon-ex Teracristal, con la corona di cristallo.'],
  }],
  ['Storie e origine', {
    owner: ['Pokémon degli Allenatori', 'Di Brock, di Misty, del Team Rocket, di N…'],
    dark: ['Oscuri', 'Pokémon «Dark», plagiati dal Team Rocket.'],
    light: ['Chiari', 'Pokémon «Light» di Neo Destiny.'],
    delta: ['Specie Delta δ', 'Pokémon di un tipo diverso dal solito.'],
    past: ['Paradosso: Antico', 'Pokémon Paradosso del passato, come Lunaruggente e Koraidon.'],
    future: ['Paradosso: Futuro', 'Pokémon Paradosso del futuro, come Eroeferreo e Miraidon.'],
    alola: ['Forme di Alola', 'Forme regionali di Alola.'],
    galar: ['Forme di Galar', 'Forme regionali di Galar.'],
    hisui: ['Forme di Hisui', 'Forme regionali di Hisui.'],
    paldea: ['Forme di Paldea', 'Forme regionali di Paldea.'],
  }],
  ['Numerazione', { secret: ['Segrete', 'Il numero supera il totale stampato sulla carta, come 215/203.'] }],
];
export const INFO = Object.fromEntries(GROUPS.flatMap(([g, o]) => Object.entries(o).map(([k, [name, text]]) => [k, { name, text, group: g }])));
export const KEYS = Object.keys(INFO);

const lists = new Map(), by = new Map(), NONE = [];
export function prepare(sets, raw) {
  lists.clear(); by.clear();
  const at = new Map(sets.map((s) => [s.id, s]));
  for (const k of KEYS) {
    const l = [];
    for (const [sid, ix] of Object.entries(raw[k] || {})) for (const i of ix) {
      const c = at.get(sid) && at.get(sid).cards[i];
      if (!c) continue;
      l.push(c);
      (by.get(c) || by.set(c, []).get(c)).push(k);
    }
    lists.set(k, l.sort((a, b) => (a.set === b.set ? 0 : a.set.date < b.set.date ? 1 : -1)));
  }
}
export const ready = () => lists.size > 0;
export const of = (card) => by.get(card) || NONE;
export const has = (card, k) => of(card).includes(k);
export const cards = (k) => lists.get(k) || NONE;
