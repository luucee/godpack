// Scansione multipla: una sola foto, più carte disposte in file.
import * as V from './vision.js';
import * as art from './art.js';
import * as sound from './sound.js';
import { session } from './recog.js';
import { limit } from './trust.js';
import { modes } from './scan.js';

const box = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const middle = (q) => ({ x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 });
const width = (q) => Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y);
const rest = () => new Promise((ok) => setTimeout(ok, 0)); // lascia aggiornare lo schermo

// Dove cercare attorno a ogni posto della griglia: prima vicino, poi più lontano, più grande o più piccola.
const TRIES = [];
for (const z of [1, 0.88, 1.13]) for (const dx of [0, -0.2, 0.2, -0.38, 0.38]) for (const dy of [0, -0.16, 0.16, -0.32, 0.32]) TRIES.push([z, dx, dy]);
TRIES.sort((a, b) => Math.hypot(a[1], a[2]) - Math.hypot(b[1], b[2]) || Math.abs(a[0] - 1) - Math.abs(b[0] - 1));

// Sposta, ingrandisce e ruota il riquadro finché il disegno somiglia di più a una carta nota.
function climb(im, start, other) {
  const w = width(start), like = (q) => art.nearest(art.see(im, q), 1)[0].s;
  const turn = (q, dx, dy, z, a) => { const m = middle(q), c = Math.cos(a) * z, s = Math.sin(a) * z; return q.map((p) => ({ x: m.x + dx + (p.x - m.x) * c - (p.y - m.y) * s, y: m.y + dy + (p.x - m.x) * s + (p.y - m.y) * c })); };
  let best = start, top = -1;
  const test = (q) => { const s = like(q); if (s > top + 1e-4) { top = s; best = q; return true; } return false; };
  for (const z of [1, 0.93]) for (const dx of [0, -0.045, 0.045]) for (const dy of [0, -0.05, 0.05]) test(turn(start, dx * w, dy * w, z, 0));
  if (other) test(other);
  for (let d = 0.03; d > 0.004; d /= 2) for (let n = 0; n < 2; n++) {
    let moved = false;
    for (const [x, y, z, a] of [[d, 0, 1, 0], [-d, 0, 1, 0], [0, d, 1, 0], [0, -d, 1, 0], [0, 0, 1 + d, 0], [0, 0, 1 - d, 0], [0, 0, 1, d * 0.7], [0, 0, 1, -d * 0.7]]) if (test(turn(best, x * w, y * w, z, a))) moved = true;
    if (!moved) break;
    if (top < 0.35) break; // non c'è nulla di noto: inutile insistere
  }
  best.like = top;
  return best;
}
// Posto vuoto: dentro il riquadro non c'è un disegno.
export function plain(im, q) {
  const m = middle(q), S = art.sample(im, q.map((p) => ({ x: m.x + (p.x - m.x) * 0.8, y: m.y + (p.y - m.y) * 0.8 })), 36, 50);
  let s = 0, t = 0, n = 0;
  for (let i = 0; i < S.length; i += 3) { const l = 0.3 * S[i] + 0.59 * S[i + 1] + 0.11 * S[i + 2]; s += l; t += l * l; n++; }
  return Math.sqrt(t / n - (s / n) ** 2) < 20;
}

// pic: canvas con la foto; cells: riquadri attesi {x,y,w,h} in pixel della foto; step(i, carta) a ogni carta trovata.
export async function scan(pic, cells, step, loose = false) {
  await art.load();
  const im = V.small(pic, pic.width, pic.height, Math.min(1600, (170 / cells[0].w) * Math.max(pic.width, pic.height))), k = im.k;
  const found = [];
  const judge = (i, q) => art.nearest(art.see(i, q), 1)[0].s;
  const free = (q) => { const m = middle(q); return found.every((f) => Math.hypot(f.at.x - m.x, f.at.y - m.y) > width(q) * 0.55); };
  // Dove deve stare ogni posto: prima la griglia sullo schermo, poi la disposizione vera, dedotta dalle carte già trovate.
  const place = (i) => {
    const c = cells[i], x = c.x + c.w / 2, y = c.y + c.h / 2, ok = found.filter((f) => f.like > 0.6), n = ok.length;
    if (!n) return { x: x * k, y: y * k, z: 1, n };
    const mean = (g) => ok.reduce((s, f) => s + g(f), 0) / n, from = (f) => ({ x: cells[f.cell].x + c.w / 2, y: cells[f.cell].y + c.h / 2 });
    const ax = mean((f) => from(f).x), ay = mean((f) => from(f).y), bx = mean((f) => f.at.x), by = mean((f) => f.at.y);
    // Minimi quadrati, tirati verso la griglia finché le carte trovate sono poche o tutte in fila.
    // La griglia vera è in proporzione alle carte: se sono più grandi del riquadro, anche le distanze lo sono.
    const pull = (c.w * c.w) / 4, z = mean((f) => width(f.small)) / (c.w * k);
    let xx = pull, yy = pull, xy = 0, ux = pull * k * z, uy = 0, vx = 0, vy = pull * k * z;
    for (const f of ok) {
      const g = from(f), px = g.x - ax, py = g.y - ay, qx = f.at.x - bx, qy = f.at.y - by;
      xx += px * px; yy += py * py; xy += px * py; ux += px * qx; uy += py * qx; vx += px * qy; vy += py * qy;
    }
    const det = xx * yy - xy * xy, dx = x - ax, dy = y - ay;
    return { x: bx + ((ux * yy - uy * xy) * dx + (uy * xx - ux * xy) * dy) / det, y: by + ((vx * yy - vy * xy) * dx + (vy * xx - vx * xy) * dy) / det, z, n };
  };
  const seek = async (i, last) => {
    const c = cells[i], at = place(i);
    let best = null;
    for (const [z, dx, dy] of TRIES) {
      if (at.n > 2 && Math.hypot(dx, dy) > 0.25) break; // si sa già dove sta: cercare lontano porta fuori strada
      const w = c.w * k * z * at.z, h = c.h * k * z * at.z;
      const start = box(at.x + dx * c.w * k - w / 2, at.y + dy * c.h * k - h / 2, w, h);
      const q = V.seek(im, start, c.w * k * 0.13, c.w * k, judge);
      if (q && free(q) && (!best || q.like > best.like)) best = q;
      if (best && best.like > 0.72) break;
    }
    // Tasche, riflessi, fondo dello stesso colore: il contorno inganna, allora si fa guidare dal disegno.
    if (last && (!best || best.like < 0.8)) {
      const w = c.w * k * at.z, h = c.h * k * at.z, q = climb(im, box(at.x - w / 2, at.y - h / 2, w, h), best);
      if (free(q) && (!best || q.like > best.like + 0.03)) best = q;
    }
    await rest();
    return best;
  };
  if (loose) { // foto dalla libreria: non si sa quanto la griglia riempie l'immagine, lo dice la prima carta trovata
    const W = pic.width / 2, H = pic.height / 2, all = cells;
    let top = null;
    for (const z of [1, 0.86, 0.74, 0.62]) {
      const at = all.map((c) => ({ x: W + (c.x - W) * z, y: H + (c.y - H) * z, w: c.w * z, h: c.h * z })), n = Math.floor(at.length / 2);
      for (const i of [n, 0, at.length - 1]) {
        cells = at;
        const q = await seek(i);
        if (q && (!top || q.like > top.like + 0.02)) top = { like: q.like, at };
        if (q && q.like > 0.72) break;
      }
      if (top && top.like > 0.72) break;
    }
    cells = top ? top.at : all;
  }
  const order = [...cells.keys()].sort((a, b) => mid(cells, a) - mid(cells, b)); // dal centro, dove la foto è più dritta
  for (const pass of [0, 1]) {
    for (const i of order) {
      if (found.some((f) => f.cell === i)) continue;
      const q = await seek(i, pass);
      // Al primo giro tiene solo le certe; le altre si riprovano sapendo già come è disposta la griglia.
      if (!q || (!pass && q.like < 0.6) || (q.like < 0.55 && plain(im, q))) { if (pass) step(i, null); continue; }
      const one = { cell: i, at: middle(q), small: q, like: q.like, quad: q.map((p) => ({ x: p.x / k, y: p.y / k })) };
      const s = session();
      s.look(im, q);
      let r = s.verdict();
      if ((!r.sure || r.p < limit()) && width(one.quad) > 480) { // abbastanza grande da leggere anche il numero
        try { await s.read(cut(pic, one.quad)); r = s.verdict(); } catch (e) { /* senza testo decide il disegno */ }
      }
      Object.assign(one, { card: r.list[0] || null, list: r.list, p: r.p, clues: r.clues, auto: !!r.sure && r.p >= limit() });
      found.push(one);
      step(i, one);
      await rest();
    }
  }
  return found.sort((a, b) => a.cell - b.cell);
}
const mid = (cells, i) => Math.hypot(cells[i].x - cells.reduce((s, c) => s + c.x, 0) / cells.length, cells[i].y - cells.reduce((s, c) => s + c.y, 0) / cells.length);

// Ritaglia prima la zona attorno alla carta: raddrizzare l'intera foto per ognuna costerebbe troppa memoria.
export function piece(pic, quad) {
  const xs = quad.map((p) => p.x), ys = quad.map((p) => p.y), m = width(quad) * 0.12;
  const x = Math.max(0, Math.floor(Math.min(...xs) - m)), y = Math.max(0, Math.floor(Math.min(...ys) - m));
  const c = V.makeCanvas(Math.min(pic.width, Math.ceil(Math.max(...xs) + m)) - x, Math.min(pic.height, Math.ceil(Math.max(...ys) + m)) - y);
  c.getContext('2d').drawImage(pic, -x, -y);
  return { c, quad: quad.map((p) => ({ x: p.x - x, y: p.y - y })) };
}
function cut(pic, quad) {
  const { c, quad: q } = piece(pic, quad), out = V.warp(c, c.width, c.height, q);
  c.width = 0;
  return out;
}

/* ---- schermata ---- */
let host, on = {}, stream, busy = false;
const $ = (q) => host.querySelector(q);
const LAYOUTS = { '3x3': [3, 3], '2x2': [2, 2], '1x3': [3, 1] };
let layoutKey = LAYOUTS[localStorage.getItem('page')] ? localStorage.getItem('page') : '3x3';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function stop() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = host = null; busy = false;
}
const say = (t) => { if (host) $('.msg').textContent = t; };

// Riquadri della griglia dentro uno spazio W x H, con un po' d'aria fra una carta e l'altra.
export function grid(key, W, H, top = 0, fill = 0.96) {
  const [cols, rows] = LAYOUTS[key], gap = 0.05;
  const w = Math.min((W * fill) / (cols + (cols - 1) * gap), (H * fill) / ((rows + (rows - 1) * gap) * (88 / 63))), h = (w * 88) / 63;
  const x0 = (W - w * (cols + (cols - 1) * gap)) / 2, y0 = top + (H - h * (rows + (rows - 1) * gap)) / 2;
  return Array.from({ length: cols * rows }, (_, i) => ({ x: x0 + (i % cols) * w * (1 + gap), y: y0 + Math.floor(i / cols) * h * (1 + gap), w, h }));
}

// on: { one(), ready(), done(trovate, foto, posti), undo(), next() }
export async function start(el, handlers, icons) {
  stop();
  host = el; on = handlers;
  host.innerHTML = `<div class="cam many" data-phase="search"><video playsinline muted autoplay></video><svg class="cells"></svg>
    <div class="bar-top"><span class="ico"></span>${modes(true)}
    <label class="ico" aria-label="Usa una foto">${icons.photo}<input type="file" accept="image/*" hidden></label></div><p class="msg" role="status" aria-live="polite"></p>
    <div class="panel"><div class="info"><p class="hint">Anche in un raccoglitore. I posti vuoti vanno bene.</p>
    <div class="vers">${Object.entries({ '3x3': '3 × 3', '2x2': '2 × 2', '1x3': '3 in fila' }).map(([k, t]) => `<button data-page="${k}" aria-pressed="${k === layoutKey}">${t}</button>`).join('')}</div></div>
    <div class="ctl"><button class="add shoot" disabled>Acquisisci tutte</button></div><div class="strip" aria-label="Appena scansionate"></div></div></div>`;
  $('[data-mode=one]').onclick = () => on.one();
  $('input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f && !busy) fromFile(f); };
  host.querySelectorAll('[data-page]').forEach((b) => { b.onclick = () => { layoutKey = b.dataset.page; localStorage.setItem('page', layoutKey); host.querySelectorAll('[data-page]').forEach((x) => x.setAttribute('aria-pressed', x === b)); layout(); }; });
  $('.shoot').onclick = capture;
  on.ready();
  layout();
  say('Avvio la fotocamera…');
  const mine = host;
  art.load().catch(() => {});
  try {
    // Chiede il massimo: con nove carte ogni pixel conta. Se il telefono non ci arriva, dà quello che ha.
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    if (host !== mine) { st.getTracks().forEach((t) => t.stop()); return; }
    stream = st;
    $('video').srcObject = st;
    await $('video').play();
    if (host !== mine) return;
    say('Allinea le carte nei riquadri');
    $('.shoot').disabled = false;
  } catch (e) { if (host === mine) say('Fotocamera non disponibile: usa una foto'); }
}
function area() { const top = 84; return { W: host.clientWidth, top, H: host.clientHeight - $('.panel').offsetHeight - top - 8 }; }
export function layout() {
  if (!host || busy || !$('.cells')) return;
  const { W, H, top } = area();
  $('.cells').innerHTML = grid(layoutKey, W, H, top).map((c, i) => `<rect data-i="${i}" x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="6"/>`).join('');
}

async function capture() {
  const v = $('video'), mine = host;
  if (busy || !v.videoWidth) return;
  busy = true;
  $('.shoot').disabled = true;
  say('Tieni fermo…');
  // Aspetta un attimo di quiete, altrimenti la foto viene mossa.
  const t = V.makeCanvas(48, 48), g = t.getContext('2d', { willReadFrequently: true });
  let past = null;
  for (let n = 0; n < 12; n++) {
    g.drawImage(v, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data;
    let s = 0;
    if (past) for (let i = 0; i < d.length; i += 4) s += Math.abs(d[i + 1] - past[i + 1]);
    if (past && s / 2304 < 2.5) break;
    past = d;
    await wait(70);
    if (host !== mine) return;
  }
  t.width = 0;
  const pic = V.makeCanvas(v.videoWidth, v.videoHeight);
  pic.getContext('2d').drawImage(v, 0, 0);
  stream.getTracks().forEach((x) => x.stop());
  stream = null;
  const W = host.clientWidth, H = host.clientHeight, k = Math.max(W / pic.width, H / pic.height), ox = (pic.width * k - W) / 2, oy = (pic.height * k - H) / 2;
  const a = area(), cells = grid(layoutKey, a.W, a.H, a.top).map((c) => ({ x: (c.x + ox) / k, y: (c.y + oy) / k, w: c.w / k, h: c.h / k }));
  await work(pic, cells, { k, ox, oy }, false);
}
async function fromFile(file) {
  const mine = host, img = new Image(), src = URL.createObjectURL(file);
  busy = true;
  $('.shoot').disabled = true;
  say('Apro la foto…');
  img.src = src;
  try { await img.decode(); } catch (e) { URL.revokeObjectURL(src); busy = false; say('Non riesco ad aprire questa foto'); return; }
  if (host !== mine) return;
  const z = Math.min(1, 4000 / Math.max(img.naturalWidth, img.naturalHeight)), pic = V.makeCanvas(Math.round(img.naturalWidth * z), Math.round(img.naturalHeight * z));
  pic.getContext('2d').drawImage(img, 0, 0, pic.width, pic.height);
  URL.revokeObjectURL(src);
  if (stream) stream.getTracks().forEach((x) => x.stop());
  stream = null;
  const a = area(), k = Math.min(a.W / pic.width, a.H / pic.height);
  await work(pic, grid(layoutKey, pic.width, pic.height), { k, ox: -(a.W - pic.width * k) / 2, oy: -(a.top + (a.H - pic.height * k) / 2) }, true);
}
async function work(pic, cells, { k, ox, oy }, loose) {
  const mine = host, svg = $('.cells');
  pic.className = 'shot';
  Object.assign(pic.style, { width: `${pic.width * k}px`, height: `${pic.height * k}px`, left: `${-ox}px`, top: `${-oy}px` });
  $('video').remove();
  $('.cam').prepend(pic);
  $('.cam').dataset.phase = 'read';
  svg.innerHTML = '';
  sound.play('see');
  let n = 0, seen = 0;
  const step = (i, one) => {
    if (host !== mine) return;
    say(`Riconosco: ${++n} di ${cells.length}`);
    if (!one) return;
    seen++;
    svg.insertAdjacentHTML('beforeend', `<polygon class="${one.auto ? 'yes' : 'ask'}" points="${one.quad.map((p) => `${(p.x * k - ox).toFixed(1)},${(p.y * k - oy).toFixed(1)}`).join(' ')}"/>`);
    sound.play(one.auto ? 'ok' : 'doubt');
  };
  say('Cerco le carte…');
  let found = [];
  try { found = await scan(pic, cells, step, loose); } catch (e) { say('Non riesco ad analizzare la foto'); }
  if (host !== mine) return;
  busy = false;
  $('.cam').dataset.phase = seen ? 'added' : 'search';
  say(seen ? 'Fatto' : 'Nessuna carta trovata');
  on.done(found, pic, cells.length);
}
