// Ricerca dei bordi della carta, raddrizzamento e ritaglio delle zone di testo.
import { guesses, middle, upside } from './spread.js';

export const CARD_W = 900;
export const CARD_H = 1257; // 63 x 88 mm

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function small(src, w, h, max) {
  const k = Math.min(1, max / Math.max(w, h));
  const c = makeCanvas(Math.round(w * k), Math.round(h * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, c.width, c.height);
  return { k, w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
}

function edgeScore(im, ax, ay, bx, by, nx, ny) {
  const N = 36;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const t = 0.08 + (0.84 * i) / (N - 1);
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    const x1 = Math.round(x + nx * 1.5), y1 = Math.round(y + ny * 1.5);
    const x2 = Math.round(x - nx * 1.5), y2 = Math.round(y - ny * 1.5);
    if (x1 < 0 || y1 < 0 || x2 < 0 || y2 < 0 || x1 >= im.w || x2 >= im.w || y1 >= im.h || y2 >= im.h) continue;
    const p = (y1 * im.w + x1) * 4, q = (y2 * im.w + x2) * 4;
    const diff = Math.max(Math.abs(im.d[p] - im.d[q]), Math.abs(im.d[p + 1] - im.d[q + 1]), Math.abs(im.d[p + 2] - im.d[q + 2]));
    sum += Math.min(diff, 70);
  }
  return sum / N;
}

const cross = (p, q, r, s) => {
  const d = (p.x - q.x) * (r.y - s.y) - (p.y - q.y) * (r.x - s.x);
  if (Math.abs(d) < 1e-6) return null;
  const a = p.x * q.y - p.y * q.x, b = r.x * s.y - r.y * s.x;
  return { x: (a * (r.x - s.x) - (p.x - q.x) * b) / d, y: (a * (r.y - s.y) - (p.y - q.y) * b) / d };
};

// Quad = [alto-sx, alto-dx, basso-dx, basso-sx]. Sposta ogni lato sul bordo più netto vicino.
function refine(im, quad, range) {
  const step = Math.max(1, range / 9);
  const lines = [];
  let total = 0;
  for (let s = 0; s < 4; s++) {
    const a = quad[s], b = quad[(s + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len; // verso l'esterno
    const cand = [];
    let max = 0;
    for (let o1 = -range; o1 <= range; o1 += step) {
      for (let o2 = Math.max(-range, o1 - range * 0.7); o2 <= Math.min(range, o1 + range * 0.7); o2 += step) {
        const v = edgeScore(im, a.x + nx * o1, a.y + ny * o1, b.x + nx * o2, b.y + ny * o2, nx, ny);
        cand.push([v, o1, o2]);
        if (v > max) max = v;
      }
    }
    // Il bordo interno (cornice/illustrazione) è spesso netto quanto quello esterno: preferisci l'esterno.
    let best = [0, 0, 0], reach = -Infinity;
    if (max > 12) for (const c of cand) if (c[0] >= max * 0.8 && c[1] + c[2] + c[0] / 20 > reach) { best = c; reach = c[1] + c[2] + c[0] / 20; }
    total += max;
    lines.push([
      { x: a.x + nx * best[1], y: a.y + ny * best[1] },
      { x: b.x + nx * best[2], y: b.y + ny * best[2] },
    ]);
  }
  const out = [];
  for (let s = 0; s < 4; s++) {
    const l = lines[(s + 3) % 4], m = lines[s];
    out.push(cross(l[0], l[1], m[0], m[1]) || quad[s]);
  }
  return { quad: out, score: total / 4 };
}

const rectQuad = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const scale = (q, k) => q.map((p) => ({ x: p.x * k, y: p.y * k }));

const side = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

// Bordo misurato a tratti: in ogni tratto fa la media della differenza *con segno* tra fuori e dentro.
// Così il rumore e il testo si annullano, mentre un confine debole ma continuo (argento su grigio) resta.
const SEG = 9, PER = 5;
function border(im, ax, ay, bx, by, nx, ny) {
  let sum = 0, hit = 0;
  for (let s = 0; s < SEG; s++) {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < PER; i++) {
      const t = 0.06 + (0.88 * (s * PER + i)) / (SEG * PER - 1), x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      const x1 = Math.round(x + nx * 1.5), y1 = Math.round(y + ny * 1.5), x2 = Math.round(x - nx * 1.5), y2 = Math.round(y - ny * 1.5);
      if (x1 < 0 || y1 < 0 || x2 < 0 || y2 < 0 || x1 >= im.w || x2 >= im.w || y1 >= im.h || y2 >= im.h) continue;
      const p = (y1 * im.w + x1) * 4, q = (y2 * im.w + x2) * 4;
      r += im.d[p] - im.d[q]; g += im.d[p + 1] - im.d[q + 1]; b += im.d[p + 2] - im.d[q + 2];
    }
    const m = Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) / PER;
    sum += Math.min(m, 60);
    if (m > 6) hit++;
  }
  return { v: sum / SEG, hit: hit / SEG };
}

// Appena fuori dal bordo vero c'è lo sfondo, e poco più in là ancora lo stesso sfondo.
// Fuori dalla cornice interna invece c'è il bordo della carta, e poi il colore cambia di nuovo.
function calm(im, a, b, nx, ny, w) {
  const strip = (o) => {
    const out = [];
    for (let s = 0; s < 6; s++) {
      let r = 0, g = 0, l = 0, n = 0;
      for (let i = 0; i < 5; i++) {
        const t = 0.08 + (0.84 * (s * 5 + i)) / 29, x = Math.round(a.x + (b.x - a.x) * t + nx * o), y = Math.round(a.y + (b.y - a.y) * t + ny * o);
        if (x < 0 || y < 0 || x >= im.w || y >= im.h) continue;
        const p = (y * im.w + x) * 4;
        r += im.d[p]; g += im.d[p + 1]; l += im.d[p + 2]; n++;
      }
      out.push(n > 2 ? [r / n, g / n, l / n] : null);
    }
    return out;
  };
  const near = strip(2.5), far = [strip(w * 0.03), strip(w * 0.045)];
  let sum = 0, n = 0;
  near.forEach((c, i) => {
    if (!c) return;
    let d = 0;
    for (const f of far) if (f[i]) d = Math.max(d, ...c.map((v, k) => Math.abs(v - f[i][k])));
    sum += Math.min(d, 40) / 40; n++;
  });
  return n ? 1 - sum / n : 0.5;
}

// Sceglie i quattro lati insieme: tra i bordi netti vicini a `quad` cerca quelli che formano una carta vera (63 x 88).
const W = { keep: 10, off: 18, skew: 8, lean: 3, far: 0.7, out: 4, calm: 2.5, edge: 0.3 };
function fit(im, quad, range, base = side(quad[0], quad[1])) {
  const step = Math.max(1, range / 10), sides = [], mid = { x: (quad[0].x + quad[2].x) / 2, y: (quad[0].y + quad[2].y) / 2 };
  for (let s = 0; s < 4; s++) {
    const a = quad[s], b = quad[(s + 1) % 4], len = side(a, b) || 1;
    const nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len;
    const at = (o1, o2) => border(im, a.x + nx * o1, a.y + ny * o1, b.x + nx * o2, b.y + ny * o2, nx, ny).v;
    const all = [];
    for (let o1 = -range; o1 <= range; o1 += step) for (let o2 = -range; o2 <= range; o2 += step) {
      if (Math.abs(o1 - o2) <= range * 1.2) { const v = at(o1, o2); if (v > 4) all.push([v, o1, o2]); }
    }
    all.sort((x, y) => y[0] - x[0]);
    const keep = [];
    for (const c of all) {
      if (keep.length === W.keep) break;
      // Uno solo per distanza dal centro: altrimenti le varianti del bordo più colorato scacciano quello vero.
      if (!keep.some((k) => Math.abs(k[1] + k[2] - c[1] - c[2]) < step * 2.4)) keep.push(c);
    }
    sides.push(keep.map(([v, o1, o2]) => {
      for (let d = step / 2; d >= 0.3; d /= 2) { // rifinitura fine attorno al candidato
        let b1 = o1, b2 = o2;
        for (const p1 of [-d, 0, d]) for (const p2 of [-d, 0, d]) { const w = at(o1 + p1, o2 + p2); if (w > v) { v = w; b1 = o1 + p1; b2 = o2 + p2; } }
        o1 = b1; o2 = b2;
      }
      const p = { x: a.x + nx * o1, y: a.y + ny * o1 }, q = { x: b.x + nx * o2, y: b.y + ny * o2 };
      return { p, q, v: border(im, p.x, p.y, q.x, q.y, nx, ny).hit + (W.edge * v) / 60 + W.calm * calm(im, p, q, nx, ny, s % 2 ? (len * 63) / 88 : len) };
    }));
  }
  let best = null, top = -Infinity;
  for (const t of sides[0]) for (const l of sides[3]) {
    const A = cross(l.p, l.q, t.p, t.q);
    if (!A) continue;
    for (const r of sides[1]) {
      const B = cross(t.p, t.q, r.p, r.q);
      if (!B) continue;
      const w1 = side(A, B);
      for (const b of sides[2]) {
        const edges = t.v + r.v + b.v + l.v;
        if (edges + 0.4 * W.out < top) continue;
        const C = cross(r.p, r.q, b.p, b.q), D = cross(b.p, b.q, l.p, l.q);
        if (!C || !D) continue;
        const w2 = side(D, C), h1 = side(B, C), h2 = side(A, D);
        const v = edges
          - W.off * Math.abs(Math.log((w1 + w2) / (h1 + h2) / (63 / 88)))
          - W.skew * (Math.abs(Math.log(w1 / w2)) + Math.abs(Math.log(h1 / h2)))
          - W.lean * (Math.abs((B.x - A.x) * (D.x - A.x) + (B.y - A.y) * (D.y - A.y)) / (w1 * h2))
          - W.far * (Math.hypot((A.x + C.x) / 2 - mid.x, (A.y + C.y) / 2 - mid.y) / w1)
          + W.out * Math.log(w1 / base);
        if (v > top) { top = v; best = [A, B, C, D]; best.score = v; }
      }
    }
  }
  return best;
}

// La carta è già circa dentro la cornice mostrata a schermo.
export function findNear(src, w, h, rect) {
  const im = small(src, w, h, 640);
  const q = scale(rectQuad(rect.x, rect.y, rect.w, rect.h), im.k);
  return scale(fit(im, q, rect.w * im.k * 0.1) || q, 1 / im.k);
}

// Il contorno è già noto (rilevato dal vivo): basta rifinirlo sul fotogramma scattato.
export function findFrom(src, w, h, quad) {
  const im = small(src, w, h, 640);
  const width = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y) * im.k;
  const q = scale(quad, im.k);
  return scale(fit(im, q, width * 0.06) || q, 1 / im.k);
}

/* ---- rilevamento dal vivo ----
   Usa sempre gli stessi canvas: su iPhone crearne uno per fotogramma esaurisce la memoria. */
function isCard(im, [a, b, c, d], minWidth) {
  const t = side(a, b), r = side(b, c), u = side(d, c), l = side(a, d);
  const ratio = (t + u) / (r + l);
  if (ratio < 0.64 || ratio > 0.79 || Math.min(t, u) < minWidth) return false;
  if (Math.min(t, u) / Math.max(t, u) < 0.88 || Math.min(l, r) / Math.max(l, r) < 0.88) return false;
  let least = 1, sum = 0, quiet = 0;
  for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]]) {
    const n = side(p, q), nx = (q.y - p.y) / n, ny = -(q.x - p.x) / n, { hit } = border(im, p.x, p.y, q.x, q.y, nx, ny);
    least = Math.min(least, hit); sum += hit; quiet += calm(im, p, q, nx, ny, t);
  }
  return least >= 0.55 && sum >= 3 && quiet >= 2.5; // intorno a una carta c'è calma, dentro una pagina scritta no
}

// Cerca una carta attorno a `start`; judge dice quanto il disegno dentro il contorno somiglia a una carta nota.
export function seek(im, start, range, base, judge) {
  const q = fit(im, start, range, base);
  if (!q || !isCard(im, q, base * 0.6)) return null;
  q.like = judge(im, q);
  return q;
}

// Il contorno non dice qual è il lato alto: lo decide il disegno. Restituisce gli angoli nell'ordine giusto, con la somiglianza.
export function upright(im, q, judge) {
  const a = judge(im, q);
  if (a > 0.62) return Object.assign([...q], { like: a });
  const u = upside(q), b = judge(im, u);
  return b > a ? Object.assign(u, { like: b }) : Object.assign([...q], { like: a });
}
// Una carta sola, girata in qualsiasi modo: fra i rettangoli possibili quello che somiglia di più a una carta nota.
export function turned(im, judge, { min = 0.17, near = null, tries = 6, sure = 0.6 } = {}) {
  let best = null, n = 0;
  for (const g of guesses(im, { min, max: 1, keep: 24 })) {
    if (near) { const m = middle(g.q); if (Math.abs(m.x - near.x) > near.w * 0.4 || Math.abs(m.y - near.y) > near.h * 0.35) continue; }
    if (++n > tries) break;
    let q = upright(im, g.q, judge);
    if (q.like > 0.3 || g.score > 1.3) {
      const r = fit(im, q, g.w * 0.05, g.w);
      if (r && isCard(im, r, g.w * 0.8)) { const u = upright(im, r, judge); if (u.like > q.like - 0.03) q = Object.assign(u, { score: r.score }); }
    }
    if (q.score === undefined && q.like < 0.5) continue;
    if (!best || q.like > best.like + 0.02) best = q;
    if (best.like > sure) break;
  }
  return best;
}

const STARTS = [[1.2, 0], [0.82, 0], [1.12, 0.1], [1.35, 0], [1, 0.14], [1, -0.12], [0.8, 0.12]];
const SMALL = [[0.64, 0], [0.72, 0.08], [0.55, 0], [0.72, -0.1], [0.62, 0.14], [0.6, -0.14]]; // carta lontana
export function liveEye() {
  const view = makeCanvas(1, 1), g = view.getContext('2d', { willReadFrequently: true });
  const lens = makeCanvas(320, 150), f = lens.getContext('2d', { willReadFrequently: true });
  const mini = makeCanvas(27, 48), h = mini.getContext('2d', { willReadFrequently: true });
  let last = null, ratio = 1, past = null, seen = null, turn = 0;
  return {
    // Restituisce i quattro angoli in pixel del video, oppure null.
    find(v, w, h, rect, judge, far = false) {
      const k = ratio = 400 / Math.max(w, h);
      const W = Math.round(w * k), H = Math.round(h * k);
      if (view.width !== W || view.height !== H) { view.width = W; view.height = H; last = null; }
      g.drawImage(v, 0, 0, W, H);
      const im = { w: W, h: H, d: g.getImageData(0, 0, W, H).data }, rw = rect.w * k;
      seen = im;
      const at = (f, dy = 0) => rectQuad(rect.x * k + (rw * (1 - f)) / 2, rect.y * k + (rect.h * k * (1 - f)) / 2 + dy * rect.h * k, rw * f, rect.h * k * f);
      // Oltre a seguire il contorno di prima riparte dalla cornice e, a turno, da una carta più vicina, lontana o fuori centro.
      const list = far && turn % 2 ? SMALL : STARTS, [f, dy] = list[(far ? turn >> 1 : turn) % list.length], starts = [[last, rw * 0.05], [at(1), rw * 0.12]];
      turn++;
      if (judge || !last) starts.push([at(f, dy), rw * 0.12]);
      let best = null;
      for (const [q, range] of starts) {
        let r = q && fit(im, q, range, rw);
        if (!r || !isCard(im, r, rw * (far ? 0.45 : 0.6))) continue;
        // judge: quanto il disegno dentro il contorno somiglia a una carta nota. Conta più della nitidezza dei bordi.
        if (judge) { const edge = r.score; r = upright(im, r, judge); r.score = edge * 0.1 + r.like * 10; }
        if (!best || r.score > best.score + (judge ? 0.2 : 0.3)) best = r;
      }
      // Storta, di lato, capovolta: a fotogrammi alterni la cerca con qualsiasi rotazione.
      if (judge && (!best || best.like < 0.5) && turn % 2) {
        const r = turned(im, judge, { near: { x: (rect.x + rect.w / 2) * k, y: (rect.y + rect.h / 2) * k, w: rw, h: rect.h * k } });
        if (r && (!best || r.like > best.like + 0.05)) best = Object.assign(r, { score: (r.score || 0) * 0.1 + r.like * 10 });
      }
      last = best;
      return last && scale(last, 1 / k);
    },
    // Quanto è cambiata l'immagine dall'ultimo fotogramma (0 = identica): dice se la carta è ferma meglio del contorno.
    motion() {
      h.imageSmoothingQuality = 'medium';
      h.drawImage(view, 0, 0, 27, 48);
      const d = h.getImageData(0, 0, 27, 48).data;
      let sum = 0;
      if (past) for (let i = 0; i < d.length; i += 4) sum += Math.abs(d[i] - past[i]) + Math.abs(d[i + 1] - past[i + 1]) + Math.abs(d[i + 2] - past[i + 2]);
      const out = past ? sum / (27 * 48 * 3) : 255;
      past = d;
      return out;
    },
    // Nitidezza sui pixel nativi di titolo e numero, resa indipendente dal contrasto.
    focus(v, q) {
      const w = side(q[0], q[1]), h = side(q[0], q[3]);
      const at = (fx, fy) => ({ x: q[0].x + (q[1].x - q[0].x) * fx + (q[3].x - q[0].x) * fy, y: q[0].y + (q[1].y - q[0].y) * fx + (q[3].y - q[0].y) * fy });
      const n = at(0.18, 0.035), b = at(0.08, 0.9);
      const cw = Math.min(320, w * 0.6), ch = Math.min(75, h * 0.07);
      f.drawImage(v, n.x, n.y, cw, ch, 0, 0, cw, ch);
      f.drawImage(v, b.x, b.y, cw, ch, 0, 75, cw, ch);
      let total = 0;
      for (const y0 of [0, 75]) {
        const cW = Math.floor(cw), cH = Math.floor(ch), d = f.getImageData(0, y0, cW, cH).data;
        let lap = 0, sum = 0, sq = 0, c = 0;
        for (let y = 1; y < cH - 1; y++) for (let x = 1; x < cW - 1; x++) {
          const p = (y * cW + x) * 4 + 1, z = d[p];
          lap += Math.abs(4 * z - d[p - 4] - d[p + 4] - d[p - cW * 4] - d[p + cW * 4]);
          sum += z; sq += z * z; c++;
        }
        total += lap / c / (Math.sqrt(Math.max(0, sq / c - (sum / c) ** 2)) + 10);
      }
      return total;
    },
    get frame() { return { im: seen, k: ratio }; }, // pixel dell'ultimo fotogramma ridotto
    close() { view.width = lens.width = mini.width = 0; },
  };
}

// Foto dalla libreria: prova più dimensioni e tieni il rettangolo dai bordi più netti.
export function findAnywhere(src, w, h) {
  const im = small(src, w, h, 480);
  const fit = Math.min(im.w, (im.h * 63) / 88);
  let best = null;
  for (const f of [0.95, 0.85, 0.75, 0.65, 0.55, 0.45]) {
    const cw = fit * f, ch = (cw * 88) / 63;
    for (const dx of [-0.1, 0, 0.1]) for (const dy of [-0.1, 0, 0.1]) {
      const r = refine(im, rectQuad((im.w - cw) / 2 + dx * cw, (im.h - ch) / 2 + dy * ch, cw, ch), cw * 0.07);
      const [a, b, c, d] = r.quad;
      const top = Math.hypot(b.x - a.x, b.y - a.y), side = Math.hypot(d.x - a.x, d.y - a.y);
      const ratio = top / side;
      if (ratio < 0.6 || ratio > 0.84) continue;
      const v = r.score + 10 * f; // a parità di nettezza vince il rettangolo più grande
      if (!best || v > best.v) best = { v, quad: r.quad };
    }
  }
  const cw = fit * 0.8, ch = (cw * 88) / 63;
  return scale(best ? best.quad : rectQuad((im.w - cw) / 2, (im.h - ch) / 2, cw, ch), 1 / im.k);
}

function homography(q, W, H) {
  // (0,0),(W,0),(W,H),(0,H) -> q
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  return [(p1.x - p0.x + g * p1.x) / W, (p3.x - p0.x + h * p3.x) / H, p0.x,
    (p1.y - p0.y + g * p1.y) / W, (p3.y - p0.y + h * p3.y) / H, p0.y, g / W, h / H];
}

export function warp(src, w, h, quad) {
  const k = Math.min(1, 2200 / Math.max(w, h));
  const s = makeCanvas(Math.round(w * k), Math.round(h * k));
  const sg = s.getContext('2d', { willReadFrequently: true });
  sg.drawImage(src, 0, 0, s.width, s.height);
  const S = sg.getImageData(0, 0, s.width, s.height).data;
  const out = makeCanvas(CARD_W, CARD_H);
  const og = out.getContext('2d', { willReadFrequently: true });
  const od = og.createImageData(CARD_W, CARD_H), O = od.data;
  const [a, b, c, d, e, f, g, i] = homography(scale(quad, k), CARD_W, CARD_H);
  const W = s.width, Hh = s.height;
  for (let y = 0, o = 0; y < CARD_H; y++) {
    for (let x = 0; x < CARD_W; x++, o += 4) {
      const z = g * x + i * y + 1;
      const u = (a * x + b * y + c) / z, v = (d * x + e * y + f) / z;
      const x0 = u | 0, y0 = v | 0;
      O[o + 3] = 255;
      if (u < 0 || v < 0 || x0 >= W - 1 || y0 >= Hh - 1) continue;
      const fx = u - x0, fy = v - y0, p = (y0 * W + x0) * 4, q = p + W * 4;
      for (let ch = 0; ch < 3; ch++) {
        O[o + ch] = (S[p + ch] * (1 - fx) + S[p + 4 + ch] * fx) * (1 - fy) + (S[q + ch] * (1 - fx) + S[q + 4 + ch] * fx) * fy;
      }
    }
  }
  og.putImageData(od, 0, 0);
  s.width = s.height = 0; // libera subito memoria: iPhone 8 ha 2 GB
  return out;
}

// Ritaglio in scala di grigi con contrasto locale: regge riflessi e sfondi holo.
export function textCrop(card, [fx, fy, fw, fh], zoom, invert = false) {
  const x = Math.round(fx * CARD_W), y = Math.round(fy * CARD_H);
  const w = Math.round(fw * CARD_W), h = Math.round(fh * CARD_H);
  const c = makeCanvas(Math.round(w * zoom), Math.round(h * zoom));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(card, x, y, w, h, 0, 0, c.width, c.height);
  const im = g.getImageData(0, 0, c.width, c.height), D = im.data;
  const W = c.width, H = c.height, gray = new Float32Array(W * H);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.3 * D[i * 4] + 0.59 * D[i * 4 + 1] + 0.11 * D[i * 4 + 2];
  const I = new Float64Array((W + 1) * (H + 1));
  for (let yy = 0; yy < H; yy++) {
    let row = 0;
    for (let xx = 0; xx < W; xx++) {
      row += gray[yy * W + xx];
      I[(yy + 1) * (W + 1) + xx + 1] = I[yy * (W + 1) + xx + 1] + row;
    }
  }
  const R = Math.round(22 * zoom);
  for (let yy = 0; yy < H; yy++) {
    const y0 = Math.max(0, yy - R), y1 = Math.min(H, yy + R + 1);
    for (let xx = 0; xx < W; xx++) {
      const x0 = Math.max(0, xx - R), x1 = Math.min(W, xx + R + 1);
      const mean = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      let v = 170 + (gray[yy * W + xx] - mean) * 2.2;
      if (invert) v = 340 - v;
      const o = (yy * W + xx) * 4;
      D[o] = D[o + 1] = D[o + 2] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}

// Toglie ombre e dominanti: porta la luce, zona per zona e con prudenza, verso quella dell'immagine del catalogo.
export function relight(card, ref) {
  const NX = 5, NY = 7, g = card.getContext('2d', { willReadFrequently: true });
  const im = g.getImageData(0, 0, CARD_W, CARD_H), D = im.data;
  const cells = (d, w, h) => {
    const sum = new Float64Array(NX * NY * 4), st = Math.max(1, Math.round(w / 150));
    for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) {
      const c = (Math.min(NY - 1, ((y / h) * NY) | 0) * NX + Math.min(NX - 1, ((x / w) * NX) | 0)) * 4, p = (y * w + x) * 4;
      sum[c] += d[p]; sum[c + 1] += d[p + 1]; sum[c + 2] += d[p + 2]; sum[c + 3]++;
    }
    return sum;
  };
  const A = cells(D, CARD_W, CARD_H), B = cells(ref.d, ref.w, ref.h), G = new Float32Array(NX * NY * 3);
  for (let c = 0; c < NX * NY; c++) for (let k = 0; k < 3; k++) {
    const r = (B[c * 4 + k] / B[c * 4 + 3] + 12) / (A[c * 4 + k] / A[c * 4 + 3] + 12);
    G[c * 3 + k] = Math.min(1.6, Math.max(0.75, r)) ** 0.75;
  }
  for (let y = 0, p = 0; y < CARD_H; y++) {
    const v = Math.min(NY - 1.001, Math.max(0, (y / CARD_H) * NY - 0.5)), y0 = v | 0, fy = v - y0;
    for (let x = 0; x < CARD_W; x++, p += 4) {
      const u = Math.min(NX - 1.001, Math.max(0, (x / CARD_W) * NX - 0.5)), x0 = u | 0, fx = u - x0, c = (y0 * NX + x0) * 3, e = c + NX * 3;
      for (let k = 0; k < 3; k++) D[p + k] *= (G[c + k] * (1 - fx) + G[c + 3 + k] * fx) * (1 - fy) + (G[e + k] * (1 - fx) + G[e + 3 + k] * fx) * fy;
    }
  }
  g.putImageData(im, 0, 0);
  return card;
}

// Foto da tenere: livelli prudenti (niente colori inventati) e un filo di nitidezza.
// La foto è venuta male? 'blur' sfocata, 'glare' con un riflesso, '' va bene. im e ref: immagini ridotte della carta raddrizzata.
// Sfocatura: quanto dei salti di luce sopravvive a un'altra sfocatura. Su carte vere: nitide sotto 0,38, sfocate sopra 0,46.
export function flaw(im, ref = null) {
  const { w, h, d } = im, G = new Float32Array(w * h);
  for (let i = 0; i < G.length; i++) G[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
  const soft = (step, A, B, a, b) => { // step: passo lungo la riga; A..B quante righe; a..b punti di ogni riga
    let all = 0, lost = 0;
    const next = step === 1 ? w : 1;
    for (let r = A; r < B; r++) for (let i = a; i < b; i++) {
      const p = r * next + i * step, D = Math.abs(G[p + step] - G[p]), E = Math.abs(G[p + 5 * step] - G[p - 4 * step]) / 9;
      all += D; if (D > E) lost += D - E;
    }
    return all ? 1 - lost / all : 1;
  };
  const mx = Math.round(w * 0.045), my = Math.round(h * 0.04);
  if (Math.max(soft(1, my, h - my, mx, w - mx), soft(w, mx, w - mx, my, h - my)) > 0.46) return 'blur';
  if (ref) { // bianco pieno dove il catalogo non è chiaro
    let n = 0, t = 0;
    for (let y = my; y < h - my; y += 4) for (let x = mx; x < w - mx; x += 4) {
      const p = y * w + x, q = (((y * ref.h) / h | 0) * ref.w + ((x * ref.w) / w | 0)) * 4;
      t++; if (G[p] > 250 && 0.3 * ref.d[q] + 0.59 * ref.d[q + 1] + 0.11 * ref.d[q + 2] < 185) n++;
    }
    if (n / t > 0.05) return 'glare';
  }
  return '';
}
export function enhance(card) {
  const g = card.getContext('2d', { willReadFrequently: true });
  const im = g.getImageData(0, 0, CARD_W, CARD_H), D = im.data, hist = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < D.length; i += 28) { hist[(D[i] * 77 + D[i + 1] * 151 + D[i + 2] * 28) >> 8]++; n++; }
  let lo = 0, hi = 255;
  for (let s = 0; lo < 255 && (s += hist[lo]) < n * 0.005;) lo++;
  for (let s = 0; hi > 0 && (s += hist[hi]) < n * 0.01;) hi--;
  lo = Math.min(lo, 40);
  const gain = Math.min(1.45, Math.max(1, 248 / Math.max(60, hi - lo)));
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = (i - lo) * gain + 2;
  const W4 = CARD_W * 4, src = new Uint8ClampedArray(D);
  for (let y = 1; y < CARD_H - 1; y++) {
    for (let p = y * W4 + 4, e = p + W4 - 8; p < e; p++) {
      if ((p & 3) === 3) continue;
      const c = src[p], v = c + (4 * c - src[p - 4] - src[p + 4] - src[p - W4] - src[p + W4]) * 0.22;
      D[p] = lut[v < 0 ? 0 : v > 255 ? 255 : v | 0];
    }
  }
  g.putImageData(im, 0, 0);
  return card;
}
