// Scansione multipla: una sola foto, più carte sparse su un piano, comunque girate. Nessuno schema da rispettare.
import * as V from './vision.js';
import * as art from './art.js';
import * as sound from './sound.js';
import { session } from './recog.js';
import { limit } from './trust.js';
import { modes, pileButton } from './scan.js';
import { guesses, middle, width, inside, upside } from './spread.js';

const rest = () => new Promise((ok) => setTimeout(ok, 0)); // lascia aggiornare lo schermo
const zoom = (q, z) => q.map((p) => ({ x: p.x * z, y: p.y * z }));
const like = (im, q) => art.closest(art.see(im, q));
const upright = (im, q) => V.upright(im, q, like);
const clash = (q, o) => inside(o, middle(q)) || inside(q, middle(o)) || Math.hypot(middle(q).x - middle(o).x, middle(q).y - middle(o).y) < Math.min(width(q), width(o)) * 0.7;

// Sposta, ingrandisce e ruota il contorno finché il disegno somiglia di più a una carta nota.
function climb(im, start, wide) {
  const w = width(start), move = (q, dx, dy, z, a) => { const m = middle(q), c = Math.cos(a) * z, s = Math.sin(a) * z; return q.map((p) => ({ x: m.x + dx + (p.x - m.x) * c - (p.y - m.y) * s, y: m.y + dy + (p.x - m.x) * s + (p.y - m.y) * c })); };
  let best = start, top = like(im, start);
  const test = (q) => { const s = like(im, q); if (s > top + 1e-4) { top = s; best = q; return true; } return false; };
  if (wide) for (const z of [1, 0.93]) for (const dx of [0, -0.045, 0.045]) for (const dy of [0, -0.05, 0.05]) test(move(start, dx * w, dy * w, z, 0));
  for (let d = 0.03; d > 0.004 && top > 0.35; d /= 2) for (let n = 0; n < 2; n++) {
    let moved = false;
    for (const [x, y, z, a] of [[d, 0, 1, 0], [-d, 0, 1, 0], [0, d, 1, 0], [0, -d, 1, 0], [0, 0, 1 + d, 0], [0, 0, 1 - d, 0], [0, 0, 1, d * 0.7], [0, 0, 1, -d * 0.7]]) if (test(move(best, x * w, y * w, z, a))) moved = true;
    if (!moved) break;
  }
  return Object.assign([...best], { like: top, score: start.score || 0 });
}
// Dentro il contorno non c'è un disegno: tasca vuota, foglio, tavolo.
export function plain(im, q) {
  const m = middle(q), S = art.sample(im, q.map((p) => ({ x: m.x + (p.x - m.x) * 0.8, y: m.y + (p.y - m.y) * 0.8 })), 36, 50);
  let s = 0, t = 0, n = 0;
  for (let i = 0; i < S.length; i += 3) { const l = 0.3 * S[i] + 0.59 * S[i + 1] + 0.11 * S[i + 2]; s += l; t += l * l; n++; }
  return Math.sqrt(t / n - (s / n) ** 2) < 20;
}

// Occhiata dal vivo: i contorni delle carte che riconosce già, in pixel della sorgente.
export function glance(src, w, h, most = 26) {
  const im = V.small(src, w, h, 720), out = [];
  let n = 0;
  for (const g of guesses(im, { keep: 60 })) {
    if (out.some((o) => clash(g.q, o))) continue;
    if (++n > most + out.length) break;
    const q = upright(im, g.q);
    if (q.like > 0.5) out.push(q);
  }
  return out.map((q) => zoom(q, 1 / im.k));
}

// pic: canvas con la foto; step(trovata, quante) a ogni carta. Restituisce le carte nell'ordine di lettura.
export async function scan(pic, step = () => {}) {
  await art.load();
  const low = V.small(pic, pic.width, pic.height, 800), im = V.small(pic, pic.width, pic.height, 1600), z = im.k / low.k;
  const list = guesses(low), found = [], weak = [];
  await rest();
  const size = () => { const l = found.map((f) => width(f)).sort((a, b) => a - b); return l[l.length >> 1]; };
  const fits = (q, slack) => found.length < 2 || Math.abs(Math.log(width(q) / size())) < slack; // sullo stesso piano le carte sono grandi uguali
  const free = (q) => !found.some((o) => clash(q, o));
  const judge = (i, q) => Math.max(like(i, q), like(i, upside(q)));
  const take = (q) => { found.push(q); step(zoom(q, 1 / im.k), found.length); };
  let last = Date.now();
  const begun = last;
  const breathe = async () => { if (Date.now() - last > 60) { await rest(); last = Date.now(); } };
  for (const g of list) {
    const raw = zoom(g.q, z);
    if (!free(raw) || !fits(raw, 0.45)) continue;
    if (Date.now() - begun > 6000) break; // sfondo pieno di righe: bastano i contorni migliori
    await breathe();
    let q = upright(im, raw);
    q.score = g.score;
    if (q.like > 0.3) {
      const w = width(raw), r = V.seek(im, q, w * 0.05, w, judge);
      if (r) { const u = upright(im, r); if (u.like > q.like - 0.03) q = Object.assign(u, { score: g.score }); }
    }
    if (q.like > 0.6 && free(q)) take(q); else weak.push(q);
  }
  // Riflessi e bustine: il contorno c'è ma il disegno va cercato meglio.
  const hope = (q) => q.like + (q.score >= 1.25 && fits(q, 0.25) ? 0.3 : 0); // prima i contorni netti e grandi come le altre carte
  weak.sort((a, b) => hope(b) - hope(a));
  const until = Date.now() + 2500;
  for (const w of weak.slice(0, 20)) {
    if (hope(w) < 0.36 || Date.now() > until) break;
    if (!free(w) || !fits(w, 0.3)) continue;
    await breathe();
    let q = climb(im, w);
    if (q.like < 0.55 || !free(q)) continue;
    // Se lì c'è un contorno molto più netto, la carta è quella: resta anche se il disegno convince poco.
    const clear = weak.filter((o) => o.score >= 1.3 && clash(o, q) && fits(o, 0.12)).sort((a, b) => b.like - a.like)[0];
    if (clear && q.score < 1.3) { const c = climb(im, clear); q = free(c) ? Object.assign(c, { score: clear.score }) : q; }
    take(q);
  }
  // Raccoglitore o carte in fila: fra i bordi delle tasche la carta si trova accanto alle altre.
  for (let more = true, n = 0; more && n < 3; n++) {
    more = false;
    for (const s of spots(found, im)) {
      if (!free(s) || plain(im, s)) continue;
      await breathe();
      const q = climb(im, upright(im, s), true);
      if (q.like > 0.55 && free(q)) { take(q); more = true; }
    }
  }
  // Rettangoli che sembrano carte ma non somigliano a nulla: te li mostra lo stesso, solo se il contorno è netto
  // e grande come le altre: una tovaglia a quadri è piena di rettangoli.
  weak.sort((a, b) => b.score - a.score);
  if (found.filter((q) => q.like > 0.65).length > 1) for (const w of weak) {
    if (w.score < 1.3 || !free(w) || !fits(w, 0.12) || plain(im, w)) continue;
    const r = V.seek(im, w, width(w) * 0.04, width(w), () => 0);
    if (!r || !free(r)) continue;
    take(Object.assign(upright(im, r), { odd: true }));
  }
  const out = [], top = found.reduce((a, b) => (b.like > (a ? a.like : 0) ? b : a), null);
  const sharp = (q) => q.odd || (q.score >= (found.length > 3 ? 1.1 : 1.3) && q !== top && top.like > 0.75 && Math.abs(Math.log(width(q) / width(top))) < 0.12);
  for (const q of order(found)) {
    const one = { quad: zoom(q, 1 / im.k), like: q.like };
    const s = session(), faint = q.like < 0.62 && !sharp(q); // tovaglie, copertine, riflessi
    s.look(im, q);
    let r = s.verdict();
    if (faint && q.like < 0.57 && r.p < 0.1) { step(one.quad, found.length, null); continue; }
    if ((!r.sure || r.p < limit()) && width(one.quad) > 300) { // abbastanza grande da leggere anche il numero
      try { await s.read(cut(pic, one.quad)); r = s.verdict(); } catch (e) { /* senza testo decide il disegno */ }
    }
    if (faint && r.p < 0.2) { step(one.quad, found.length, null); continue; }
    Object.assign(one, { card: r.list[0] || null, list: r.list, p: r.p, clues: r.clues, auto: !!r.sure && r.p >= limit() });
    out.push(one);
    step(one.quad, found.length, one, out.length);
    await rest();
  }
  return out;
}
// Posti accanto alle carte trovate, solo se fra loro c'è già una fila regolare.
function spots(found, im) {
  const ax = (q) => ({ m: middle(q), u: { x: (q[1].x - q[0].x + q[2].x - q[3].x) / 2, y: (q[1].y - q[0].y + q[2].y - q[3].y) / 2 }, v: { x: (q[3].x - q[0].x + q[2].x - q[1].x) / 2, y: (q[3].y - q[0].y + q[2].y - q[1].y) / 2 } });
  const L = found.map(ax), pu = [], pv = [];
  for (const a of L) for (const b of L) {
    if (a === b) continue;
    const uu = a.u.x ** 2 + a.u.y ** 2, vv = a.v.x ** 2 + a.v.y ** 2, dx = b.m.x - a.m.x, dy = b.m.y - a.m.y, i = (dx * a.u.x + dy * a.u.y) / uu, j = (dx * a.v.x + dy * a.v.y) / vv;
    if (Math.abs(a.u.x * b.u.y - a.u.y * b.u.x) > uu * 0.1) continue;
    if (i > 0.97 && i < 1.25 && Math.abs(j) < 0.1) pu.push(i);
    if (j > 0.97 && j < 1.25 && Math.abs(i) < 0.12) pv.push(j);
  }
  if (pu.length + pv.length < 2) return [];
  const mid = (l, o) => { const k = l.length ? l : o; return [...k].sort((a, b) => a - b)[k.length >> 1]; }, su = mid(pu, pv), sv = mid(pv, pu), out = [];
  found.forEach((q, n) => {
    for (const [i, j] of [[su, 0], [-su, 0], [0, sv], [0, -sv]]) {
      const { u, v } = L[n], s = q.map((p) => ({ x: p.x + u.x * i + v.x * j, y: p.y + u.y * i + v.y * j }));
      if (s.every((p) => p.x > -4 && p.y > -4 && p.x < im.w + 4 && p.y < im.h + 4) && !out.some((o) => clash(o, s))) out.push(s);
    }
  });
  return out;
}
// Ordine di lettura: per righe, dall'alto a sinistra.
function order(l) {
  const rest = [...l].sort((a, b) => middle(a).y - middle(b).y), out = [];
  while (rest.length) {
    const y = middle(rest[0]).y, h = width(rest[0]) * 0.6, row = rest.filter((q) => middle(q).y - y < h);
    out.push(...row.sort((a, b) => middle(a).x - middle(b).x));
    for (const q of row) rest.splice(rest.indexOf(q), 1);
  }
  return out;
}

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
let host, on = {}, stream, busy = false, eye = null;
const $ = (q) => host.querySelector(q);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const count = (n) => (n === 1 ? '1 carta' : `${n} carte`);

export function stop() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (eye) eye.width = 0;
  stream = host = eye = null; busy = false;
}
const say = (t) => { if (host && $('.msg').textContent !== t) $('.msg').textContent = t; };
const points = (q, k, x, y) => q.map((p) => `${(p.x * k + x).toFixed(1)},${(p.y * k + y).toFixed(1)}`).join(' ');

// on: { mode(tipo), ready(), done(trovate, foto), undo(), next() }
export async function start(el, handlers, icons) {
  stop();
  host = el; on = handlers;
  host.innerHTML = `<div class="cam many" data-phase="search"><video playsinline muted autoplay></video><svg class="cells"></svg>
    <div class="bar-top"><span class="ico"></span>${modes('many')}
    <label class="ico" aria-label="Usa una foto">${icons.photo}<input type="file" accept="image/*" hidden></label></div><p class="msg" role="status" aria-live="polite"></p>
    <div class="panel"><div class="aids"><span></span>${pileButton}</div><div class="info"><p class="hint">Metti le carte come vuoi, anche storte o girate, senza coprirle.</p></div>
    <div class="ctl"><button class="add shoot" disabled>Acquisisci</button></div><div class="strip" aria-label="Appena scansionate"></div></div></div>`;
  host.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => on.mode(b.dataset.mode); });
  $('input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f && !busy) fromFile(f); };
  $('.shoot').onclick = capture;
  on.ready();
  say('Avvio la fotocamera…');
  const mine = host;
  art.load().catch(() => {});
  try {
    // Chiede il massimo: con tante carte ogni pixel conta. Se il telefono non ci arriva, dà quello che ha.
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    if (host !== mine) { st.getTracks().forEach((t) => t.stop()); return; }
    stream = st;
    $('video').srcObject = st;
    await $('video').play();
    if (host !== mine) return;
    say('Inquadra le carte');
    $('.shoot').disabled = false;
    watch(mine);
  } catch (e) { if (host === mine) say('Fotocamera non disponibile: usa una foto'); }
}
// Parte dell'immagine che si vede davvero, sopra al pannello: solo lì si cercano le carte.
function seen(w, h) {
  const W = host.clientWidth, H = host.clientHeight, k = Math.max(W / w, H / h), x = (w - W / k) / 2, y = (h - H / k) / 2;
  return { k, x, y, w: W / k, h: Math.min(h - y, (H - $('.panel').offsetHeight + 6) / k) };
}
// Dal vivo segna le carte che vede, così sai prima di scattare se ci sono tutte.
async function watch(mine) {
  try { await art.load(); } catch (e) { return; } // senza impronte si può comunque scattare più tardi
  let none = 0;
  while (host === mine && !busy && stream) {
    const v = $('video');
    let ms = 0;
    if (v.videoWidth && !document.hidden) {
      const t = performance.now(), s = seen(v.videoWidth, v.videoHeight), z = 720 / Math.max(s.w, s.h);
      eye = eye || V.makeCanvas(1, 1);
      const W = Math.round(s.w * z), H = Math.round(s.h * z);
      if (eye.width !== W || eye.height !== H) { eye.width = W; eye.height = H; }
      eye.getContext('2d', { willReadFrequently: true }).drawImage(v, s.x, s.y, s.w, s.h, 0, 0, W, H);
      const l = glance(eye, W, H);
      ms = performance.now() - t;
      $('.cells').innerHTML = l.map((q) => `<polygon class="live" points="${points(q, s.k / z, 0, 0)}"/>`).join('');
      none = l.length ? 0 : none + 1;
      say(l.length ? `Vedo ${count(l.length)}` : none > 6 ? 'Non vedo carte: più luce o più vicino' : 'Inquadra le carte');
      $('.shoot').textContent = l.length ? `Acquisisci ${count(l.length)}` : 'Acquisisci';
    }
    await wait(Math.max(180, ms)); // non tiene il telefono sempre occupato
  }
}
export function layout() { if (host && !busy && stream) $('.cells').innerHTML = ''; }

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
  const s = seen(v.videoWidth, v.videoHeight), pic = V.makeCanvas(Math.round(s.w), Math.round(s.h));
  pic.getContext('2d').drawImage(v, -s.x, -s.y);
  stream.getTracks().forEach((x) => x.stop());
  stream = null;
  await work(pic, { k: s.k, x: 0, y: 0 });
}
async function fromFile(file) {
  const mine = host, img = new Image(), src = URL.createObjectURL(file);
  busy = true;
  $('.shoot').disabled = true;
  say('Apro la foto…');
  img.src = src;
  try { await img.decode(); } catch (e) { URL.revokeObjectURL(src); busy = false; $('.shoot').disabled = !stream; if (stream) watch(mine); say('Non riesco ad aprire questa foto'); return; }
  if (host !== mine) return;
  const z = Math.min(1, 4000 / Math.max(img.naturalWidth, img.naturalHeight)), pic = V.makeCanvas(Math.round(img.naturalWidth * z), Math.round(img.naturalHeight * z));
  pic.getContext('2d').drawImage(img, 0, 0, pic.width, pic.height);
  URL.revokeObjectURL(src);
  if (stream) stream.getTracks().forEach((x) => x.stop());
  stream = null;
  const W = host.clientWidth, top = 84, H = host.clientHeight - $('.panel').offsetHeight - top - 8, k = Math.min(W / pic.width, H / pic.height);
  await work(pic, { k, x: (W - pic.width * k) / 2, y: top + (H - pic.height * k) / 2 });
}
async function work(pic, { k, x, y }) {
  const mine = host, svg = $('.cells');
  pic.className = 'shot';
  Object.assign(pic.style, { width: `${pic.width * k}px`, height: `${pic.height * k}px`, left: `${x}px`, top: `${y}px` });
  $('video').remove();
  $('.cam').prepend(pic);
  $('.cam').dataset.phase = 'read';
  $('.shoot').textContent = 'Riconosco…';
  svg.innerHTML = '';
  sound.play('see');
  // Prima compaiono i contorni, poi ognuno prende il suo colore: verde in collezione, giallo da riconoscere meglio.
  const step = (quad, all, one, i) => {
    if (host !== mine) return;
    const at = points(quad, k, x, y), old = [...svg.children].find((e) => e.getAttribute('points') === at);
    if (one === undefined) { say(`Trovate ${count(all)}`); if (!old) svg.insertAdjacentHTML('beforeend', `<polygon class="live" points="${at}"/>`); return; }
    if (!one) { if (old) old.remove(); return; }
    say(`Riconosco: ${i} di ${all}`);
    if (old) old.setAttribute('class', one.auto ? 'yes' : 'ask');
    sound.play(one.auto ? 'ok' : 'doubt');
  };
  say('Cerco le carte…');
  let found = [];
  try { found = await scan(pic, step); } catch (e) { say('Non riesco ad analizzare la foto'); }
  if (host !== mine) return;
  busy = false;
  $('.cam').dataset.phase = found.length ? 'added' : 'search';
  say(found.length ? 'Fatto' : 'Nessuna carta trovata');
  on.done(found, pic);
}
