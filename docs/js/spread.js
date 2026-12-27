// Trova da sé le carte sparse su un piano: quante sono, dove sono, quanto grandi e come sono girate.
// Prima i segmenti dritti dell'immagine, poi le coppie di segmenti che possono essere due lati di una carta 63 x 88.
const R = 88 / 63, hyp = Math.hypot;
export const middle = (q) => ({ x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 });
export const width = (q) => (hyp(q[1].x - q[0].x, q[1].y - q[0].y) + hyp(q[2].x - q[3].x, q[2].y - q[3].y)) / 2;
export const upside = (q) => [q[2], q[3], q[0], q[1]];
export function inside(q, p) {
  let n = 0;
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0) n++; }
  return n === 4 || n === 0;
}

// Bordi: per ogni pixel il canale che cambia di più, con la sua direzione.
function edges(im) {
  const { w, h, d } = im, n = w * h, X = new Float32Array(n), Y = new Float32Array(n), M = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x, o = p * 4, u = o - w * 4, v = o + w * 4;
    let best = 0;
    for (let c = 0; c < 3; c++) {
      const a = d[u + c - 4], b = d[u + c + 4], e = d[v + c - 4], f = d[v + c + 4];
      const gx = (b - a + 2 * (d[o + c + 4] - d[o + c - 4]) + f - e) / 8, gy = (e - a + 2 * (d[v + c] - d[u + c]) + f - b) / 8, m = gx * gx + gy * gy;
      if (m > best) { best = m; X[p] = gx; Y[p] = gy; }
    }
    M[p] = Math.sqrt(best);
  }
  return { w, h, X, Y, M };
}

// Segmenti: gruppi di pixel vicini il cui bordo guarda nella stessa direzione.
function segments(E, least, floor = 4) {
  const { w, h, X, Y, M } = E, used = new Uint8Array(w * h), bins = Array.from({ length: 64 }, () => []), out = [], q = new Int32Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const p = y * w + x; if (M[p] > floor) bins[Math.min(63, M[p] | 0)].push(p); }
  for (let b = 63; b >= 0; b--) for (const s of bins[b]) {
    if (used[s]) continue;
    let n = 1, sx = X[s] / M[s], sy = Y[s] / M[s], cx = sx, cy = sy;
    q[0] = s; used[s] = 1;
    for (let i = 0; i < n; i++) for (const o of [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1]) {
      const p = q[i] + o;
      if (used[p] || M[p] <= floor || (X[p] * cx + Y[p] * cy) / M[p] < 0.93) continue;
      used[p] = 1; q[n++] = p;
      sx += X[p] / M[p]; sy += Y[p] / M[p];
      const l = hyp(sx, sy) || 1; cx = sx / l; cy = sy / l;
    }
    if (n < least) continue;
    let m = 0, mx = 0, my = 0;
    for (let i = 0; i < n; i++) { const p = q[i], k = M[p]; m += k; mx += k * (p % w); my += k * ((p / w) | 0); }
    mx /= m; my /= m;
    let xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < n; i++) { const p = q[i], k = M[p], dx = (p % w) - mx, dy = ((p / w) | 0) - my; xx += k * dx * dx; yy += k * dy * dy; xy += k * dx * dy; }
    const t = 0.5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(t), uy = Math.sin(t);
    if (Math.abs(ux * cx + uy * cy) > 0.3) continue; // macchia, non una linea
    let lo = 1e9, hi = -1e9, off = 0;
    for (let i = 0; i < n; i++) { const p = q[i], dx = (p % w) - mx, dy = ((p / w) | 0) - my, a = dx * ux + dy * uy; if (a < lo) lo = a; if (a > hi) hi = a; off += Math.abs(dy * ux - dx * uy); }
    if (hi - lo < least || off / n > 2.2) continue;
    out.push({ x: mx, y: my, ux, uy, lo, hi, len: hi - lo });
  }
  return out;
}
// Un lato interrotto da un riflesso o da un dito torna intero.
function join(S) {
  const L = [...S].sort((a, b) => b.len - a.len), out = [];
  for (const s of L) {
    let c = s;
    for (const t of L) {
      if (t === s || t.len > s.len) continue;
      if (Math.abs(c.ux * t.uy - c.uy * t.ux) > 0.05) continue;
      const dx = t.x - c.x, dy = t.y - c.y;
      if (Math.abs(dy * c.ux - dx * c.uy) > 2.5) continue;
      const m = dx * c.ux + dy * c.uy, a = m - t.len / 2, b = m + t.len / 2, gap = Math.max(a - c.hi, c.lo - b);
      if (gap > Math.max(10, s.len * 0.6)) continue;
      c = { ...c, lo: Math.min(c.lo, a), hi: Math.max(c.hi, b) }; c.len = c.hi - c.lo;
    }
    out.push(s);
    if (c.len > s.len * 1.1) out.push(c);
  }
  return out;
}

// Quanto i quattro lati di un rettangolo cadono su bordi veri: frazione coperta di ciascun lato.
function support(E, cx, cy, ax, ay, w, h, least) {
  const { X, Y, M } = E, W = E.w, H = E.h, N = 14, bx = -ay, by = ax;
  let sum = 0, low = 1;
  for (let s = 0; s < 4; s++) {
    const long = s & 1, sg = s < 2 ? 1 : -1; // 0 basso, 1 destra, 2 alto, 3 sinistra
    const nx = (long ? ax : bx) * sg, ny = (long ? ay : by) * sg, tx = long ? bx : ax, ty = long ? by : ay, half = (long ? w : h) / 2, len = (long ? h : w) / 2;
    let hit = 0;
    for (let i = 0; i < N; i++) {
      const t = (-0.88 + (1.76 * i) / (N - 1)) * len, px = cx + nx * half + tx * t, py = cy + ny * half + ty * t;
      let ok = 0;
      for (let o = -1.5; o <= 1.5; o++) {
        const x = Math.round(px + nx * o), y = Math.round(py + ny * o);
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        const p = y * W + x;
        if (M[p] > 4 && Math.abs(X[p] * nx + Y[p] * ny) > M[p] * 0.9) { ok = 1; break; }
      }
      hit += ok;
    }
    hit /= N; sum += hit; if (hit < low) low = hit;
    if (low < least) return 0;
  }
  return sum / 4 + low * 0.5;
}

// Rettangoli possibili, dal più convincente: [{ q: angoli in pixel di im, w, score }]
export function guesses(im, { min = 0.07, max = 0.75, keep = 260 } = {}) {
  const E = edges(im), D = Math.min(im.w, im.h), lo = Math.max(26, Math.max(im.w, im.h) * min), hi = D * max;
  let S = join(segments(E, lo * 0.35));
  S.sort((a, b) => b.len - a.len);
  S = S.slice(0, 700);
  const all = [], seen = new Set();
  const add = (cx, cy, ax, ay, w) => {
    const h = w * R;
    if (w < lo || w > hi || cx < 0 || cy < 0 || cx > im.w || cy > im.h) return;
    if (ay < 0 || (ay === 0 && ax < 0)) { ax = -ax; ay = -ay; }
    const st = w * 0.05, key = `${Math.round(cx / st)},${Math.round(cy / st)},${Math.round(Math.log(w) * 22)},${Math.round(Math.atan2(ay, ax) * 22) % 69}`;
    if (seen.has(key)) return;
    seen.add(key);
    const v = support(E, cx, cy, ax, ay, w, h, 0.3);
    if (v > 0.75) all.push({ cx, cy, ax, ay, w, score: v });
  };
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    for (let j = i + 1; j < S.length; j++) {
      const t = S[j], cr = s.ux * t.uy - s.uy * t.ux, dt = s.ux * t.ux + s.uy * t.uy, dx = t.x - s.x, dy = t.y - s.y;
      if (Math.abs(cr) < 0.07) { // due lati opposti
        const gap = dy * s.ux - dx * s.uy, d = Math.abs(gap);
        if (d < lo) continue;
        const m = dx * s.ux + dy * s.uy, a = m - t.len / 2, b = m + t.len / 2, over = Math.min(b, s.hi) - Math.max(a, s.lo);
        if (over < Math.min(s.len, t.len) * 0.5) continue;
        for (const long of [true, false]) { // d è la larghezza (lati lunghi) oppure l'altezza (lati corti)
          const side = long ? d * R : d / R, w = long ? d : d / R, one = Math.min(a, s.lo), two = Math.max(b, s.hi);
          if (w < lo || w > hi || Math.max(s.len, t.len) > side * 1.12) continue;
          const at = two - one > side * 0.8 ? [(one + two) / 2] : [(one + two) / 2, one + side / 2, two - side / 2];
          for (const c of at) { const px = s.x + s.ux * c - (s.uy * gap) / 2, py = s.y + s.uy * c + (s.ux * gap) / 2; if (long) add(px, py, -s.uy, s.ux, w); else add(px, py, s.ux, s.uy, w); }
        }
      } else if (Math.abs(dt) < 0.12) { // due lati che fanno angolo
        const k = (dx * t.uy - dy * t.ux) / cr, X = s.x + s.ux * k, Y = s.y + s.uy * k, l = (X - t.x) * t.ux + (Y - t.y) * t.uy;
        const g1 = Math.min(Math.abs(k - s.lo), Math.abs(k - s.hi)), g2 = Math.min(Math.abs(l + t.len / 2), Math.abs(l - t.len / 2));
        if (g1 > s.len * 0.25 + 3 || g2 > t.len * 0.25 + 3) continue;
        const f1 = Math.abs(k - s.lo) < Math.abs(k - s.hi) ? 1 : -1, f2 = Math.abs(l + t.len / 2) < Math.abs(l - t.len / 2) ? 1 : -1;
        const a = f1 > 0 ? s.hi - k : k - s.lo, b = f2 > 0 ? t.len / 2 - l : l + t.len / 2;
        const e = { x: s.ux * f1, y: s.uy * f1 }, f = { x: t.ux * f2, y: t.uy * f2 };
        for (const [p, q, x, y] of [[a, b, e, f], [b, a, f, e]]) for (const w of Math.abs(p * R - q) < p * 0.12 ? [(p + q / R) / 2] : [p, q / R]) {
          if (p > w * 1.1 || q > w * R * 1.1) continue;
          add(X + (x.x * w + y.x * w * R) / 2, Y + (x.y * w + y.y * w * R) / 2, x.x, x.y, w);
        }
      }
    }
  }
  all.sort((a, b) => b.score - a.score);
  const out = [];
  for (const c of all) {
    if (out.length === keep) break;
    if (out.some((o) => hyp(o.cx - c.cx, o.cy - c.cy) < o.w * 0.09 && Math.abs(o.w - c.w) < o.w * 0.09 && Math.abs(o.ax * c.ay - o.ay * c.ax) < 0.12)) continue;
    out.push(c);
  }
  return out.map(({ cx, cy, ax, ay, w, score }) => {
    const h = w * R, bx = -ay, by = ax, P = (u, v) => ({ x: cx + ax * w * u + bx * h * v, y: cy + ay * w * u + by * h * v });
    return { q: [P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5)], w, score };
  });
}
