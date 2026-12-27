// Dal testo letto sulla carta alla carta del catalogo. Funzioni pure, senza DOM.

export const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// "001" -> "1", "TG01" -> "TG1"
export function numKey(s) {
  const m = /^([A-Z]*?)0*(\d+)([A-Z]*)$/.exec(String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''));
  return m ? m[1] + m[2] + m[3] : String(s).toUpperCase();
}

const FIX = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', B: '8' };
const digits = (s) => parseInt(s.replace(/[A-Z]/g, (c) => FIX[c]), 10);

export function parseNumbers(text) {
  const t = text.toUpperCase();
  const found = [];
  const add = (key, total) => {
    if (!found.some((f) => f.key === key && f.total === total)) found.push({ key, total });
  };
  // 025/198, TG01/TG30, SV001/SV122, GG05/GG70
  const re = /(?:^|[^A-Z0-9])(TG|GG|SV|RC|SL|H|SH|AR)?\s?([0-9OQDILZSB]{1,3})\s?[\/|\\]\s?(TG|GG|SV|RC|SL|H|SH|AR)?\s?([0-9OQDILZSB]{2,3})([0-9O]?)(?![0-9])/g;
  for (const m of t.matchAll(re)) {
    if (!/\d/.test(m[2] + m[4])) continue;
    const n = digits(m[2]);
    const tot = digits(m[4]);
    if (n > 0 && tot >= 10 && tot <= 320) add((m[1] || m[3] || '') + n, tot);
  }
  // Promo: SWSH123, SM45, XY12, SVP IT 044
  for (const m of t.matchAll(/\b(SWSH|HGSS|SM|XY|BW|DP)\s?(\d{2,3})\b/g)) add(m[1] + parseInt(m[2], 10), 0);
  for (const m of t.matchAll(/\b(SVP|MEP)\W*(?:IT|EN|[A-Z]{2})?\W*(\d{3})\b/g)) add(String(parseInt(m[2], 10)), 0);
  return found;
}

export function parseHp(text) {
  const t = text.toUpperCase();
  const m = /(?:PS|HP|P5)\s?(\d{2,3})/.exec(t) || /(\d{2,3})\s?(?:PS|HP)/.exec(t);
  const hp = m ? parseInt(m[1], 10) : 0;
  return hp >= 30 && hp <= 400 && hp % 10 === 0 ? hp : 0;
}

// Quanto bene `needle` compare dentro `hay` (1 = identico), tollerando errori di lettura.
export function fuzzyIn(needle, hay) {
  const n = needle.length;
  if (!n || !hay) return 0;
  if (hay.includes(needle)) return 1;
  let prev = new Uint8Array(hay.length + 1);
  let cur = new Uint8Array(hay.length + 1);
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    const c = needle.charCodeAt(i - 1);
    for (let j = 1; j <= hay.length; j++) {
      const sub = prev[j - 1] + (hay.charCodeAt(j - 1) === c ? 0 : 1);
      cur[j] = Math.min(sub, prev[j] + 1, cur[j - 1] + 1);
    }
    [prev, cur] = [cur, prev];
  }
  let best = n;
  for (let j = 0; j <= hay.length; j++) if (prev[j] < best) best = prev[j];
  return 1 - best / n;
}

/**
 * @param cards [{key, name, hp, set:{total, code, it}}]
 * @param read {name, bottom} testo grezzo delle due zone
 */
// Quanto il numero letto sostiene questa carta (0..1). Serve a scegliere fra ristampe con lo stesso disegno.
export function numberFit(c, text) {
  const total = String(c.set.total || ''), bottom = text.toUpperCase();
  let fit = 0;
  for (const f of parseNumbers(text)) {
    const k = f.key === c.key, t = f.total ? f.total === c.set.total : k;
    fit = Math.max(fit, k && t ? 1 : k ? 0.4 : t ? 0.2 : 0);
  }
  if (fit < 1 && c.key && total) {
    const raw = bottom.replace(/[OQ]/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z/]/g, '');
    for (const p of [`${c.key}/${total}`, `${c.key.padStart(3, '0')}/${total.padStart(3, '0')}`]) { const s = fuzzyIn(p, raw); if (s >= 0.7) fit = Math.max(fit, s * 0.9); }
  }
  const code = c.set.code.split(':')[0];
  return fit + (code.length >= 3 && new Set(bottom.split(/[^A-Z0-9]+/)).has(code) ? 0.3 : 0);
}

export function rank(cards, read, limit = 8, min = 0.75) {
  // «Si evolve da Munna» non deve far vincere la pre-evoluzione.
  const hay = norm(read.name.replace(/(?:s[i1l]\s?evolve\s+da|evolves\s+from)\s+\S+/gi, ' '));
  const bottom = read.bottom.toUpperCase();
  const nums = parseNumbers(read.bottom);
  const hp = parseHp(read.name);
  const raw = bottom.replace(/[OQ]/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z/]/g, '');
  const numSims = new Map();
  const words = new Set(bottom.split(/[^A-Z0-9]+/));
  const sims = new Map();
  const nameScore = (name) => {
    let s = sims.get(name);
    if (s === undefined) {
      const n = norm(name);
      const sim = fuzzyIn(n, hay);
      s = sim < 0.6 || (n.length <= 4 && sim < 1) ? 0
        : (sim - 0.5) * 2 * (n.length <= 3 ? 0.8 : 1) + 0.012 * Math.min(n.length, 14) * sim;
      sims.set(name, s);
    }
    return s;
  };
  const out = [];
  for (const c of cards) {
    let num = 0;
    for (const f of nums) {
      const k = f.key === c.key;
      const t = f.total ? f.total === c.set.total : k;
      num = Math.max(num, k && t ? 1 : k ? 0.4 : t ? 0.2 : 0);
    }
    let ns = nameScore(c.name);
    // Numero letto male ("0937 085"): cerca quello stampato sulla candidata tollerando un errore o due.
    if (num < 1 && c.key && c.set.total && raw) {
      const total = String(c.set.total);
      for (const p of [`${c.key}/${total}`, `${c.key.padStart(3, '0')}/${total.padStart(3, '0')}`]) {
        let s = numSims.get(p);
        if (s === undefined) { s = fuzzyIn(p, raw); numSims.set(p, s); }
        // Senza un nome a sostegno serve un numero lungo e quasi identico.
        if (s >= (ns > 0.4 ? 0.7 : p.length >= 6 ? 0.84 : 2)) num = Math.max(num, s * 0.8);
      }
    }
    // Nomi cortissimi (N, Erin, Mew) compaiono per caso nel testo sporco: servono altri indizi.
    if (num < 0.4 && norm(c.name).length <= 4) ns *= 0.5;
    if (!ns && num < 0.6) continue;
    const code = c.set.code.split(':')[0];
    const score = ns + num
      + (code.length >= 3 && words.has(code) ? 0.3 : 0)
      + (hp && hp === c.hp ? 0.15 : 0)
      + (c.set.it ? 0.05 : 0);
    if (score < min) continue;
    out.push({ card: c, score, exact: num === 1, named: ns > 0.6, weak: num < 0.4 && norm(c.name).length <= 4 });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

// Sicuro solo se il nome concorda con il numero o con l'illustrazione e nessun'altra carta è altrettanto plausibile.
export function isSure(r) {
  if (r.length && r[0].card.twins) return false; // originale o ristampa: decide chi ha la carta in mano
  // Se di una carta omonima manca l'immagine, il confronto delle illustrazioni non prova nulla.
  const blind = r.slice(1).some((x) => x.named && x.art === undefined);
  // Un numero letto per intero che appartiene a un'altra carta smentisce l'illustrazione (ristampe).
  if (r.length && !r[0].exact && r.slice(1).some((x) => x.exact)) return false;
  if (r.length && r[0].named && r[0].art > 0.8 && !blind && r.slice(1).every((x) => r[0].art - (x.art || 0) > 0.15)) return true;
  return r.length > 0 && r[0].exact && r[0].named && (r.length === 1 || r[0].score - r[1].score >= 0.2);
}
