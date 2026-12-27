// Scansione continua: riconosce la carta mentre la inquadri. Non salva nulla finché non tocchi «Aggiungi».
import * as V from './vision.js';
import * as art from './art.js';
import * as ocr from './ocr.js';
import * as sound from './sound.js';
import { session } from './recog.js';
import { image } from './catalog.js';

// fasi: search (cerco la carta), read (la riconosco), choose (serve il tuo aiuto), ok (riconosciuta), added (aggiunta)
let stream, host, on = {}, eye, timer, busy = false, paused = false;
let phase = '', card = null, list = [], s = null, miss = 0, still = 0, other = 0, since = 0, told = '', textAt = 0;
let guess = null, byHand = false; // guess: esito del riconoscimento; byHand: carta scelta da te
let like0 = 0, zoom = 0; // like0: somiglianza dell'ultimo fotogramma con la carta più vicina
let best = null, sharpest = 0; // best: fotogramma intero più nitido della carta attuale, diventerà la tua foto
const $ = (q) => host.querySelector(q);
const TICK = 70;
export const ICON = {
  photo: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.500 3.500 3 3-2.500 4.500 4"/></svg>',
  page: '<svg viewBox="0 0 24 24"><path d="M4 3.500h4v5H4zM10 3.500h4v5h-4zM16 3.500h4v5h-4zM4 9.800h4v5H4zM10 9.800h4v5h-4zM16 9.800h4v5h-4zM4 16h4v5H4zM10 16h4v5h-4zM16 16h4v5h-4z"/></svg>',
  find: '<svg viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/></svg>',
  loud: '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/></svg>',
};

export function say(t) {
  const m = host && $('.msg');
  if (!m || told === t) return;
  told = t; m.textContent = t;
}

export function stop() {
  clearTimeout(timer);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (eye) eye.close();
  if (best) best.c.width = 0;
  stream = eye = best = s = null; host = null; busy = paused = false; told = phase = ''; card = null; list = [];
}
export function pause(p) { paused = p; if (host && !p) still = 0; }
export const current = () => card;
export const verdict = () => guess; // { p, clues, first } dell'ultima carta riconosciuta

// on: { ready(), change(fase, carta, possibili), add(), manual(), tray(), many(), file(possibili, crea foto, esito) }
export async function start(el, handlers) {
  stop();
  host = el; on = handlers;
  host.innerHTML = `<div class="cam"><video playsinline muted autoplay></video>
    <div class="frame"><i></i><i></i><i></i><i></i><b class="beam"></b></div>
    <svg class="quad live"><polygon/></svg><div class="tick" aria-hidden="true"><svg viewBox="0 0 52 52"><path d="M14 27l8 8 17-18"/></svg></div>
    <div class="bar-top"><button class="ico snd" aria-label="Suoni"></button><button class="ico page" aria-label="Più carte insieme">${ICON.page}</button><p class="msg" role="status" aria-live="polite"></p>
    <label class="ico" aria-label="Usa una foto">${ICON.photo}<input type="file" accept="image/*" hidden></label></div>
    <div class="panel"><div class="info"></div>
    <div class="ctl"><button class="tray" aria-label="Aggiunte in questa sessione"></button><button class="add" disabled>Aggiungi</button>
    <button class="ico find">${ICON.find}<span>Cerca</span></button></div></div></div>`;
  const snd = $('.snd'), paint = () => { snd.innerHTML = sound.enabled() ? ICON.loud : ICON.mute; snd.setAttribute('aria-pressed', sound.enabled()); };
  paint();
  snd.onclick = () => { sound.toggle(); paint(); };
  $('input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) fromFile(f); };
  $('.find').onclick = () => on.manual();
  $('.page').onclick = () => on.many();
  $('.page').hidden = !!on.target;
  $('.tray').onclick = () => on.tray();
  $('.add').onclick = () => on.add();
  layout();
  if (on.ready) on.ready();
  go('search');
  say('Avvio la fotocamera…');
  ocr.init().catch(() => {});
  const mine = host;
  try {
    const [st] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } }),
      art.load().catch(() => {}),
    ]);
    if (host !== mine || stream) { st.getTracks().forEach((t) => t.stop()); return; } // scheda cambiata nel frattempo
    stream = st;
    $('video').srcObject = st;
    await $('video').play();
    if (host !== mine) return;
    if (!art.ready()) { offline('Riconoscimento non disponibile', 'Controlla la connessione: la prima volta devo scaricare circa 3 MB.'); return; }
    eye = V.liveEye();
    say('Inquadra una carta');
    tick();
  } catch (e) {
    if (host !== mine) return;
    offline('Fotocamera non disponibile', e && e.name === 'NotAllowedError'
      ? 'Consenti l’accesso in Impostazioni › Safari › Fotocamera, poi riapri l’app.' : 'Apri l’app da un indirizzo https:// e riprova.');
  }
}
function offline(title, text) {
  const off = document.createElement('div');
  off.className = 'off';
  off.innerHTML = `<h2>${title}</h2><p>${text} Intanto puoi cercare la carta per nome.</p>`;
  $('.cam').insertBefore(off, $('.panel'));
  say('');
}

export function layout() {
  if (!host || !$('.frame')) return;
  const W = host.clientWidth, H = host.clientHeight, top = 52, room = H - $('.panel').offsetHeight - top - 14;
  const w = Math.min(W * 0.86, (room * 63) / 88), h = (w * 88) / 63;
  Object.assign($('.frame').style, { width: `${w}px`, height: `${h}px`, left: `${(W - w) / 2}px`, top: `${top + (room - h) / 2}px` });
}

// Schermo <-> pixel del video (object-fit: cover).
function mapping(v) {
  const W = host.clientWidth, H = host.clientHeight, k = Math.max(W / v.videoWidth, H / v.videoHeight);
  return { k, ox: (v.videoWidth * k - W) / 2, oy: (v.videoHeight * k - H) / 2 };
}
function frameInVideo(v) {
  const f = $('.frame'), { k, ox, oy } = mapping(v);
  return { x: (f.offsetLeft + ox) / k, y: (f.offsetTop + oy) / k, w: f.offsetWidth / k, h: f.offsetHeight / k };
}
function outline(quad) {
  const p = $('.quad.live polygon');
  if (!quad) { p.setAttribute('points', ''); return; }
  const { k, ox, oy } = mapping($('video')), q = quad.map((c) => [c.x * k - ox, c.y * k - oy]);
  p.setAttribute('points', q.map((c) => c.map((n) => n.toFixed(1)).join()).join(' '));
  const t = $('.tick').style;
  t.left = `${(q[0][0] + q[2][0]) / 2}px`; t.top = `${(q[0][1] + q[2][1]) / 2}px`;
}

const TELL = { search: 'Inquadra una carta', read: 'La riconosco…', choose: 'Quale di queste?', ok: 'Riconosciuta', added: 'Aggiunta! Passa alla prossima' };
function go(next, c = null, l = []) {
  const same = next === phase && c === card && l.length === list.length && l.every((x, i) => x === list[i]);
  if (same) return;
  const from = phase;
  phase = next; card = c; list = l;
  if (s && s.frames && !s.locked && (next === 'ok' || next === 'choose')) s.lock();
  $('.cam').dataset.phase = phase;
  $('.add').disabled = !(phase === 'ok' || phase === 'added');
  say(TELL[phase]);
  if (phase === 'read' && from === 'search') sound.play('see');
  if (phase === 'ok') sound.play('ok');
  if (phase === 'choose' && from !== 'choose') sound.play('doubt');
  if (phase === 'added') sound.play('add');
  on.change(phase, card, list);
}
function reset() { s = null; guess = null; byHand = false; like0 = 0; other = 0; since = 0; textAt = 0; sharpest = 0; go('search'); }

// Scelta a mano fra le possibili o dalla ricerca.
export function choose(c) { if (host) { still = 0; other = 0; byHand = true; if (phase === 'search' || phase === 'read') guess = null; go('ok', c); } }
export function added() { byHand = false; go('added', card); }
export function removed() { if (phase === 'added') { go('ok', card); } }

function tick() {
  clearTimeout(timer);
  if (!host || !stream) return;
  const t0 = performance.now();
  if (!paused && !busy) look();
  // Da riconosciuta basta controllare ogni tanto che la carta sia ancora quella: scalda meno il telefono.
  timer = setTimeout(tick, Math.max(18, (phase === 'ok' || phase === 'added' ? 100 : TICK) - (performance.now() - t0)));
}

function look() {
  const v = $('video');
  if (!v || v.readyState < 2 || !v.videoWidth) return;
  const now = performance.now(), rect = frameInVideo(v);
  // Finché non è sicura di guardare una carta nota, sceglie il contorno anche in base al disegno.
  const judge = like0 < 0.6 && phase !== 'ok' && phase !== 'added' ? (im, q) => art.nearest(art.see(im, q), 1)[0].s : null;
  let quad = eye.find(v, v.videoWidth, v.videoHeight, rect, judge);
  const calm = eye.motion(), { im, k } = eye.frame, small = (q) => q.map((p) => ({ x: p.x * k, y: p.y * k }));
  still = calm < 5 ? still + 1 : 0;

  if (!quad) {
    // Bordi invisibili (fondo dello stesso colore, raccoglitore): prova se nella cornice c'è comunque una carta nota.
    const z = [1, 1.14, 0.88][zoom++ % 3], w = rect.w * z, h = rect.h * z, x = rect.x + (rect.w - w) / 2, y = rect.y + (rect.h - h) / 2;
    const r = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
    if (still && art.nearest(art.see(im, small(r)), 1)[0].s > 0.6) quad = r;
  }
  if (!quad) {
    outline(null);
    miss = miss || now;
    // Dopo «Aggiunta» passa subito alla prossima; se invece devi ancora decidere, sopporta un tremolio.
    if (phase !== 'search' && !byHand && now - miss > ({ added: 500, read: 450 }[phase] || 1100)) reset();
    if (phase === 'search' && now - miss > 7000) say('Non la vedo? Cambia sfondo o avvicinala');
    return;
  }
  miss = 0;
  outline(quad);

  if (phase === 'ok' || phase === 'added' || phase === 'choose') {
    // Confronta con l'aspetto che aveva quando l'ha riconosciuta: vale anche se l'hai scelta tu a mano.
    const like = s && s.locked ? s.same(im, small(quad)) : null;
    if (like !== null && like < 0.4 && calm < 12) { if (++other >= (phase === 'added' ? 2 : 4)) { reset(); return; } } else other = 0;
    if (!other) keep(v, quad);
    if (phase !== 'choose') return;
  }
  if (phase === 'search') { s = session(); since = now; best && (best.c.width = 0); best = null; sharpest = 0; textAt = 0; go('read'); }
  like0 = s.look(im, small(quad));
  keep(v, quad);
  if (on.target) { // foto nuova di una carta che hai già: basta che sia lei, o che tu insista
    const like = s.is(im, small(quad), on.target);
    if ((still >= 2 && s.frames >= 3 && (like === null || like > 0.35)) || now - since > 3500) go('ok', on.target);
    return;
  }
  const r = s.verdict();
  guess = r.clues && { p: r.p, clues: r.clues, first: r.list[0], list: r.list };
  if (r.sure && s.frames >= 3) { go('ok', r.sure); return; }
  if (phase === 'read') say(still ? (s.reading ? 'Leggo il numero…' : 'La riconosco…') : 'Tieni ferma la carta');
  // Il disegno non basta: legge nome e numero in sottofondo, da un fotogramma nitido.
  if (s.frames >= 4 && still >= 2 && !s.reading && s.reads < 4 && now > textAt) {
    textAt = now + 500;
    const mine = s;
    mine.read(cut(v, quad)).catch(() => { textAt = performance.now() + 4000; });
  }
  if (r.list.length && ((s.reads >= 2 && !s.reading) || now - since > 7000)) go('choose', null, r.list);
  else if (s.reads >= 3 && !r.list.length) say('Non la trovo: prova con «Cerca»');
}

// Tiene il fotogramma più nitido della carta che stai inquadrando.
function keep(v, quad) {
  if (!still) return;
  const sharp = eye.focus(v, quad);
  if (sharp <= sharpest * 1.04) return;
  sharpest = sharp;
  if (!best) best = { c: V.makeCanvas(v.videoWidth, v.videoHeight) };
  best.c.getContext('2d').drawImage(v, 0, 0);
  best.quad = quad;
}
function cut(v, quad) {
  const c = V.makeCanvas(v.videoWidth, v.videoHeight);
  c.getContext('2d').drawImage(v, 0, 0);
  const out = V.warp(c, c.width, c.height, V.findFrom(c, c.width, c.height, quad));
  c.width = 0;
  return out;
}

// La tua foto: ritagliata sull'immagine del catalogo, con luce uniforme e un filo di nitidezza.
export async function photo(c) {
  const v = host && $('video');
  if (!best && v && v.videoWidth) { best = { c: V.makeCanvas(v.videoWidth, v.videoHeight) }; best.c.getContext('2d').drawImage(v, 0, 0); const r = frameInVideo(v); best.quad = [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }]; }
  if (!best) return null;
  const { c: pic, quad } = best;
  best = null; sharpest = 0;
  return finish(pic, V.findFrom(pic, pic.width, pic.height, quad), c);
}
export async function finish(pic, quad, c) {
  const ref = await reference(c);
  if (ref) {
    const im = V.small(pic, pic.width, pic.height, 640), a = art.align(im, quad.map((p) => ({ x: p.x * im.k, y: p.y * im.k })), ref);
    if (a.score > 0.45 && a.score >= a.first) quad = a.quad.map((p) => ({ x: p.x / im.k, y: p.y / im.k }));
  }
  const out = V.warp(pic, pic.width, pic.height, quad);
  pic.width = 0;
  if (ref) V.relight(out, ref);
  return V.enhance(out);
}
async function reference(c) {
  for (const lang of c.it ? ['it', 'en'] : ['en']) {
    try {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      await new Promise((ok, no) => { im.onload = ok; im.onerror = no; setTimeout(no, 4000); im.src = image(c, 'low', lang); });
      if (im.naturalWidth > im.naturalHeight) return null; // stampata in orizzontale
      return V.small(im, im.naturalWidth, im.naturalHeight, 400);
    } catch (e) { /* offline o immagine assente */ }
  }
  return null;
}

/* ---- foto dalla libreria: angoli proposti e correggibili ---- */
async function fromFile(file) {
  if (busy) return;
  const img = new Image(), src = URL.createObjectURL(file), mine = host;
  img.src = src;
  try { await img.decode(); } catch (e) { say('Non riesco ad aprire questa foto.'); URL.revokeObjectURL(src); return; }
  if (host !== mine) return;
  const k = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
  const pic = V.makeCanvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
  pic.getContext('2d').drawImage(img, 0, 0, pic.width, pic.height);
  URL.revokeObjectURL(src);
  const quad = V.findAnywhere(pic, pic.width, pic.height);
  const handlers = on;
  stop();
  host = mine; on = handlers;
  pic.className = 'still';
  host.innerHTML = `<div class="cam"><svg class="quad"><polygon/></svg><p class="msg">Trascina i punti sugli angoli della carta</p>
    <div class="ctl low"><button class="again">Annulla</button><button class="go btn">Usa questa</button></div></div>`;
  const cam = $('.cam');
  cam.prepend(pic);
  const W = host.clientWidth, H = host.clientHeight, s = Math.min(W / pic.width, H / pic.height);
  const ox = (W - pic.width * s) / 2, oy = (H - pic.height * s) / 2;
  const draw = () => $('polygon').setAttribute('points', quad.map((p) => `${p.x * s + ox},${p.y * s + oy}`).join(' '));
  quad.forEach((p) => {
    const h = document.createElement('div');
    h.className = 'handle';
    const place = () => { h.style.left = `${p.x * s + ox}px`; h.style.top = `${p.y * s + oy}px`; };
    h.onpointerdown = (e) => h.setPointerCapture(e.pointerId);
    h.onpointermove = (e) => {
      if (!h.hasPointerCapture(e.pointerId)) return;
      const b = cam.getBoundingClientRect();
      p.x = Math.min(pic.width, Math.max(0, (e.clientX - b.left - ox) / s));
      p.y = Math.min(pic.height, Math.max(0, (e.clientY - b.top - oy) / s));
      place(); draw();
    };
    place();
    cam.insertBefore(h, $('.ctl'));
  });
  draw();
  const back = () => start(mine, handlers);
  $('.again').onclick = back;
  $('.go').onclick = async () => {
    $('.go').disabled = true;
    const out = V.warp(pic, pic.width, pic.height, quad), im = V.small(pic, pic.width, pic.height, 400), one = session();
    say('La riconosco…');
    let r = { sure: null, list: [] };
    try {
      await art.load();
      one.look(im, quad.map((p) => ({ x: p.x * im.k, y: p.y * im.k })));
      r = one.verdict();
      for (let n = 0; n < 2 && !r.sure; n++) { const copy = V.makeCanvas(out.width, out.height); copy.getContext('2d', { willReadFrequently: true }).drawImage(out, 0, 0); await one.read(copy); r = one.verdict(); }
    } catch (e) { /* resta la scelta a mano */ }
    out.width = 0;
    if (host !== mine) return;
    handlers.file(r.sure ? [r.sure] : r.list, (c) => finish(pic, quad, c), r);
  };
}
