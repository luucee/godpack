// Ricerca dei bordi della carta, raddrizzamento e ritaglio delle zone di testo.
export const CARD_W = 900;
export const CARD_H = 1257; // 63 x 88 mm

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function small(src, w, h, max) {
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

// La carta è già circa dentro la cornice mostrata a schermo.
export function findNear(src, w, h, rect) {
  const im = small(src, w, h, 640);
  const q = scale(rectQuad(rect.x, rect.y, rect.w, rect.h), im.k);
  const a = refine(im, q, rect.w * im.k * 0.09);
  return scale(refine(im, a.quad, rect.w * im.k * 0.015).quad, 1 / im.k);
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

export function sharpness(src, w, h, r) {
  const c = makeCanvas(240, 335);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, 240, 335);
  const d = g.getImageData(0, 0, 240, 335).data;
  let s = 0;
  for (let y = 1; y < 334; y += 2) for (let x = 1; x < 239; x += 2) {
    const p = (y * 240 + x) * 4 + 1;
    s += Math.abs(4 * d[p] - d[p - 4] - d[p + 4] - d[p - 960] - d[p + 960]);
  }
  return s;
}

// Impronta visiva: colori medi su griglia 12x16, normalizzati.
export function signature(src) {
  const c = makeCanvas(12, 16);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  const mid = makeCanvas(96, 128);
  mid.getContext('2d').drawImage(src, 0, 0, 96, 128);
  g.drawImage(mid, 0, 0, 12, 16);
  const d = g.getImageData(0, 0, 12, 16).data;
  const v = [];
  for (let ch = 0; ch < 3; ch++) {
    let m = 0;
    for (let i = 0; i < 192; i++) m += d[i * 4 + ch];
    m /= 192;
    for (let i = 0; i < 192; i++) v.push(d[i * 4 + ch] - m);
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}
export const similarity = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
