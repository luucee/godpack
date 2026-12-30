// Scansione continua: quando è sicura la carta entra da sola in collezione, se resta un dubbio va fra quelle da riconoscere meglio.
import * as V from './vision.js';
import * as art from './art.js';
import * as ocr from './ocr.js';
import * as sound from './sound.js';
import { session } from './recog.js';
import { image } from './catalog.js';
import { limit } from './trust.js';

// fasi: search (cerco la carta), read (la riconosco), added (sicura: è già in collezione), again (è ancora quella appena aggiunta),
//       choose (in dubbio: è già fra quelle da riconoscere meglio), ok (solo per rifare la foto di una carta che hai),
//       seen (solo in «Che carta è?»: la riconosce e apre la scheda, senza aggiungere nulla)
let stream, host, on = {}, eye, timer, busy = false, paused = false;
let phase = '', card = null, list = [], s = null, miss = 0, still = 0, other = 0, since = 0, told = '', toldAt = 0, textAt = 0;
let lastQuad = null, streak = 0, past = null; // past: l'ultima carta conclusa { card, look }, per non contarla due volte
let guess = null; // esito del riconoscimento
let like0 = 0, zoom = 0; // like0: somiglianza dell'ultimo fotogramma con la carta più vicina
let lost = 0, tiny = false; // da quando non vede nulla di noto; carta piccola nell'inquadratura
const width = (q) => Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y);
let best = null, sharpest = 0; // best: fotogramma intero più nitido della carta attuale, diventerà la tua foto
const $ = (q) => host.querySelector(q);
const TICK = 70;
export const ICON = {
  photo: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.500 3.500 3 3-2.500 4.500 4"/></svg>',
  page: '<svg viewBox="0 0 24 24"><path d="M4 3.500h4v5H4zM10 3.500h4v5h-4zM16 3.500h4v5h-4zM4 9.800h4v5H4zM10 9.800h4v5h-4zM16 9.800h4v5h-4zM4 16h4v5H4zM10 16h4v5h-4zM16 16h4v5h-4z"/></svg>',
  snap: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="5" fill="currentColor"/></svg>',
  find: '<svg viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/></svg>',
  loud: '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/></svg>',
};

export function say(t, hint = false) { // i suggerimenti restano almeno un secondo, altrimenti sfarfallano
  const m = host && $('.msg');
  if (!m || told === t || (hint && performance.now() - toldAt < 1000)) return;
  told = t; toldAt = performance.now(); m.textContent = t;
}
// Selettore in alto, uguale nelle due scansioni.
export const modes = (now) => `<div class="modes" role="group" aria-label="Tipo di scansione">${[['one', 'Singola'], ['many', 'Multipla'], ['check', 'Che carta è?']].map(([k, t]) => `<button data-mode="${k}" aria-pressed="${k === now}">${t}</button>`).join('')}</div>`;
export const pileButton = '<button class="aid pile" data-act="pile" aria-label="Come sono le carte di questa pila"></button>';

export function stop() {
  clearTimeout(timer);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (eye) eye.close();
  if (best && !best.taken) best.c.width = 0;
  if (spare) { spare.width = 0; spare = null; }
  stream = eye = best = s = null; host = null; busy = paused = false; told = phase = ''; card = null; list = []; past = lastQuad = null; tiny = false; lost = 0; like0 = 0;
}
export function pause(p) { paused = p; if (host && !p) still = 0; }
export const current = () => card;
export const verdict = () => guess; // { p, clues, first } dell'ultima carta riconosciuta

// on: { ready(), change(fase, carta, possibili), add(carta, nuova copia), doubt(possibili, esito), manual(), mode(tipo), file(possibili, crea foto, esito) }; check: solo controllo, have(carta) dice se ce l'hai
export async function start(el, handlers) {
  stop();
  host = el; on = handlers;
  host.innerHTML = `<div class="cam"><video playsinline muted autoplay></video>
    <div class="frame"><i></i><i></i><i></i><i></i><b class="beam"></b></div>
    <svg class="quad live"><polygon/></svg><div class="tick" aria-hidden="true"><svg viewBox="0 0 52 52"><path d="M14 27l8 8 17-18"/></svg></div><div class="flash"></div>
    <div class="bar-top"><button class="ico snd" aria-label="Suoni"></button>${on.target ? '<span></span>' : modes(on.check ? 'check' : 'one')}
    <label class="ico" aria-label="Usa una foto">${ICON.photo}<input type="file" accept="image/*" hidden></label></div><p class="msg" role="status" aria-live="polite"></p>
    <div class="panel"><div class="aids"><button class="aid find">${ICON.find}Cerca</button>${on.target || on.check ? '' : pileButton}${on.target ? '' : `<button class="aid snap">${ICON.snap}Scatta</button>`}</div><div class="info"></div>${on.target ? '<div class="ctl"><button class="add" disabled>Salva la foto</button></div>' : '<div class="strip" aria-label="Appena scansionate"></div>'}</div></div>`;
  const snd = $('.snd'), paint = () => { snd.innerHTML = sound.enabled() ? ICON.loud : ICON.mute; snd.setAttribute('aria-pressed', sound.enabled()); };
  paint();
  snd.onclick = () => { sound.toggle(); paint(); };
  $('input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) fromFile(f); };
  $('.find').onclick = () => on.manual();
  if (on.target) $('.add').onclick = () => on.add(card);
  else { host.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => on.mode(b.dataset.mode); }); $('.snap').onclick = snap; }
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
  const W = host.clientWidth, H = host.clientHeight, top = 70, room = H - $('.panel').offsetHeight - top - 14;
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

const TELL = { search: 'Inquadra una carta', read: 'La riconosco…', choose: 'In dubbio: l’ho messa da parte', ok: 'È lei: salva la foto', added: 'Aggiunta! Passa alla prossima', again: 'Già aggiunta. Passa alla prossima' };
const DONE = ['ok', 'added', 'again', 'choose', 'seen'];
function go(next, c = null, l = []) {
  const same = next === phase && c === card && l.length === list.length && l.every((x, i) => x === list[i]);
  if (same) return;
  const from = phase;
  phase = next; card = c; list = l;
  if (s && s.frames && !s.locked && DONE.includes(next)) s.lock();
  if (s && s.frames && DONE.includes(next)) past = { card: c, look: s.aspect() };
  $('.cam').dataset.phase = phase;
  if (on.target) $('.add').disabled = phase !== 'ok';
  if (phase === 'seen') $('.cam').dataset.have = on.have(c) ? '1' : '0';
  say(phase === 'seen' ? (on.have(c) ? 'Ce l’hai già' : 'Ti manca!') : phase === 'choose' && on.check ? 'In dubbio: quale di queste?' : TELL[phase]);
  if (phase === 'read' && from === 'search') sound.play('see');
  if (phase === 'ok') sound.play('ok');
  if (phase === 'choose') sound.play('doubt');
  if (phase === 'added') sound.play('add');
  if (phase === 'seen') sound.play(on.have(c) ? 'have' : 'add');
  on.change(phase, card, list);
}
function reset() { s = null; guess = null; like0 = 0; other = 0; since = 0; textAt = 0; sharpest = 0; streak = 0; go('search'); }

// Sicura: entra in collezione, a meno che sia ancora quella di prima.
function finish1(c) {
  if (on.target) return go('ok', c);
  if (on.check) return go('seen', c);
  if (past && past.card === c) return go('again', c);
  go('added', c);
  on.add(c, false);
}
// In dubbio: non si perde nulla, foto e possibili carte vanno nella lista da riconoscere meglio.
function doubt(l) {
  if (past && !past.card && s.frames && s.alike(past.look) > 0.62) return go('choose', null, past.list || []);
  go('choose', null, l);
  past.list = l;
  if (!on.check) on.doubt(l, guess);
}
// Carta scelta da te, dalla ricerca o fra le possibili.
export function choose(c) { if (host) { still = 0; other = 0; go(on.check ? 'seen' : 'added', c); } }
export function removed() { past = null; if (phase === 'added') reset(); }

function tick() {
  clearTimeout(timer);
  if (!host || !stream) return;
  const t0 = performance.now();
  if (!paused && !busy) look();
  // Da riconosciuta basta controllare ogni tanto che la carta sia ancora quella: scalda meno il telefono.
  timer = setTimeout(tick, Math.max(18, (DONE.includes(phase) ? 100 : TICK) - (performance.now() - t0)));
}

function look() {
  const v = $('video');
  if (!v || v.readyState < 2 || !v.videoWidth) return;
  const now = performance.now(), rect = frameInVideo(v);
  // Finché non è sicura di guardare una carta nota, sceglie il contorno anche in base al disegno.
  const judge = like0 < 0.6 && !DONE.includes(phase) ? known : null;
  // Se nella cornice non trova nulla di noto, cerca anche una carta più lontana; poi continua a seguirla.
  lost = like0 > 0.6 ? 0 : lost || now;
  const far = tiny || (!!lost && now - lost > 600);
  let quad = eye.find(v, v.videoWidth, v.videoHeight, rect, judge, far);
  const calm = eye.motion(), { im, k } = eye.frame, shrink = (q) => q.map((p) => ({ x: p.x * k, y: p.y * k }));
  still = calm < 5 ? still + 1 : 0;

  if (!quad) {
    // Bordi invisibili (fondo dello stesso colore, raccoglitore): prova se nella cornice c'è comunque una carta nota.
    const z = [1, 0.88, 1.14, 0.76, 0.66][zoom++ % 5], w = rect.w * z, h = rect.h * z, x = rect.x + (rect.w - w) / 2, y = rect.y + (rect.h - h) / 2;
    const r = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
    if (still && art.nearest(art.see(im, shrink(r)), 1)[0].s > 0.6) quad = r;
  }
  if (!quad) {
    outline(null);
    miss = miss || now;
    if (!DONE.includes(phase)) like0 = 0; // persa: torna a cercarla ovunque e con qualsiasi rotazione
    // Dopo «Aggiunta» passa subito alla prossima; se invece devi ancora decidere, sopporta un tremolio.
    if (phase !== 'search' && now - miss > ({ added: 450, again: 450, seen: 450, read: 1000 }[phase] || 1300)) {
      const fast = phase === 'read' && s.frames >= 4 && s.best > 0.5;
      reset();
      if (fast) say('Troppo veloce: rimettila un attimo');
    }
    if (phase === 'search' && now - miss > 6000) say('Non la vedo? Cambia sfondo o premi Scatta', true);
    return;
  }
  miss = 0;
  tiny = width(quad) < rect.w * 0.62;
  lastQuad = quad;
  outline(quad);

  if (DONE.includes(phase)) {
    // Confronta con l'aspetto che aveva quando l'ha riconosciuta: vale anche se l'hai scelta tu a mano.
    if (s && s.locked && calm < 12 && s.other(im, shrink(quad))) { if (++other >= (phase === 'added' || phase === 'again' || phase === 'seen' ? 2 : 4)) { reset(); return; } } else other = 0;
    if (!other) keep(v, quad);
    return;
  }
  if (phase === 'search') { s = session(); since = now; best && !best.taken && (best.c.width = 0); best = null; sharpest = 0; textAt = 0; streak = 0; go('read'); }
  like0 = s.look(im, shrink(quad));
  if (s.swapped && !on.target) { // carta cambiata prima della risposta: quella di prima, se era chiara, resta fra le dubbie
    const l = s.verdict().list;
    if (s.frames > 5 && s.best > 0.62 && best && l.length) doubt(l);
    reset();
    return;
  }
  keep(v, quad);
  if (on.target) { // foto nuova di una carta che hai già: basta che sia lei, o che tu insista
    const like = s.is(im, shrink(quad), on.target);
    if ((still >= 2 && s.frames >= 3 && (like === null || like > 0.35)) || now - since > 3500) go('ok', on.target);
    return;
  }
  const r = s.verdict();
  guess = r.clues && { p: r.p, clues: r.clues, first: r.list[0], list: r.list };
  streak = r.sure && r.sure === r.list[0] ? streak + 1 : 0;
  if (r.sure && s.frames >= 3 && (r.p >= limit() || streak >= STEADY)) { finish1(r.sure); return; }
  if (phase === 'read') { on.guess && on.guess(r.list[0] || null, r.p); say(advice(im, shrink(quad), rect, quad, calm, now) || (s.reading ? 'Leggo nome e numero…' : 'La riconosco…'), true); }
  // Il disegno non basta: legge nome e numero in sottofondo, da un fotogramma nitido.
  if (s.frames >= 4 && still >= 2 && !s.reading && s.reads < 4 && now > textAt) {
    textAt = now + 500;
    const mine = s;
    mine.read(cut(v, quad)).catch(() => { textAt = performance.now() + 4000; });
  }
  if ((s.reads >= 2 && !s.reading) || now - since > 7000) {
    // Qualcosa di rettangolare che non somiglia a nessuna carta non si salva da solo: decide chi scansiona.
    if (r.list.length && (s.best > 0.42 || (r.clues && (r.clues.num > 0.6 || r.clues.name)))) doubt(r.list);
    else if (s.reads >= 3) say('Non la trovo: premi Scatta per tenerla da parte', true);
  }
}
const known = (im, q) => art.closest(art.see(im, q));
// Su una foto ferma: la carta comunque sia girata, oppure null.
function anyWay(pic) {
  const im = V.small(pic, pic.width, pic.height, 640), q = V.turned(im, known, { tries: 20, min: 0.15 });
  return q && q.like > 0.4 ? q.map((p) => ({ x: p.x / im.k, y: p.y / im.k })) : null;
}
const STEADY = 6; // fotogrammi di fila sulla stessa carta che valgono quanto un'affidabilità sopra soglia

// Che cosa correggere nell'inquadratura; solo se il riconoscimento tarda.
function advice(im, q, rect, quad, calm, now) {
  if (now - since < 700) return '';
  if (calm > 14) return 'Tieni ferma la carta';
  const w = width(quad);
  if (w > rect.w * 1.45) return 'Allontanati un po’';
  const S = art.sample(im, q, 18, 25);
  let sum = 0, white = 0;
  for (let i = 0; i < S.length; i += 3) { const l = 0.3 * S[i] + 0.59 * S[i + 1] + 0.11 * S[i + 2]; sum += l; if (l > 246) white++; }
  if (sum / 450 < 48) return 'Poca luce: avvicinati a una lampada';
  if (white / 450 > 0.12) return 'C’è un riflesso: inclina un po’ la carta';
  if (w < rect.w * 0.6 && Math.abs(quad[1].y - quad[0].y) < w * 0.35) return 'Avvicinati un po’';
  return '';
}

// «Scatta»: usa quello che si vede adesso, legge con calma e dà sempre un esito.
async function snap() {
  const v = $('video'), mine = host;
  if (busy || paused || !v || !v.videoWidth || DONE.includes(phase)) return;
  busy = true;
  sound.play('see');
  $('.flash').animate([{ opacity: 0.8 }, { opacity: 0 }], 350);
  try {
    const rect = frameInVideo(v), pic = V.makeCanvas(v.videoWidth, v.videoHeight);
    pic.getContext('2d').drawImage(v, 0, 0);
    v.pause();
    const quad = phase === 'read' && lastQuad ? V.findFrom(pic, pic.width, pic.height, lastQuad) : (art.ready() && anyWay(pic)) || V.findNear(pic, pic.width, pic.height, rect);
    if (best && !best.taken) best.c.width = 0;
    best = { c: pic, quad }; sharpest = Infinity;
    outline(quad);
    if (phase === 'search') { s = session(); go('read'); }
    say('Leggo nome e numero…');
    const im = V.small(pic, pic.width, pic.height, 400), one = s;
    one.look(im, quad.map((p) => ({ x: p.x * im.k, y: p.y * im.k })));
    let r = one.verdict();
    for (let n = 0; n < 2 && !(r.sure && r.p >= limit()); n++) { await one.read(V.warp(pic, pic.width, pic.height, quad)).catch(() => {}); r = one.verdict(); }
    if (host !== mine) return;
    guess = r.clues && { p: r.p, clues: r.clues, first: r.list[0], list: r.list };
    if (r.sure) finish1(r.sure); else doubt(r.list);
  } finally {
    busy = false;
    if (host === mine) { sharpest = 0; miss = 0; v.play().catch(() => {}); }
  }
}

// Tiene il fotogramma più nitido della carta che stai inquadrando. Mentre lo si valuta il video va avanti: prima di sostituire
// quello buono controlla che nel nuovo ci sia ancora lei, e non il tavolo o la carta dopo.
let spare = null, tinyView = null;
function keep(v, quad) {
  if (!still || (best && best.taken === 2)) return;
  const sharp = eye.focus(v, quad);
  if (sharp <= sharpest * 1.04) return;
  const W = v.videoWidth, H = v.videoHeight;
  if (!spare || spare.width !== W || spare.height !== H) spare = V.makeCanvas(W, H);
  spare.getContext('2d').drawImage(v, 0, 0);
  if (s) {
    const k = 400 / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k);
    if (!tinyView) tinyView = V.makeCanvas(w, h);
    if (tinyView.width !== w || tinyView.height !== h) { tinyView.width = w; tinyView.height = h; }
    const g = tinyView.getContext('2d', { willReadFrequently: true });
    g.drawImage(spare, 0, 0, w, h);
    if (!s.same({ w, h, d: g.getImageData(0, 0, w, h).data }, quad.map((p) => ({ x: p.x * k, y: p.y * k })))) return;
  }
  sharpest = sharp;
  const old = best ? best.c : null;
  if (best) best.c = spare; else best = { c: spare };
  spare = old; // si riusano sempre gli stessi due
  best.quad = quad;
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
function cut(v, quad) {
  const c = V.makeCanvas(v.videoWidth, v.videoHeight);
  c.getContext('2d').drawImage(v, 0, 0);
  const out = V.warp(c, c.width, c.height, V.findFrom(c, c.width, c.height, quad));
  c.width = 0;
  return out;
}

// La tua foto: ritagliata sull'immagine del catalogo, con luce uniforme e un filo di nitidezza.
export async function photo(c, now = false) {
  const v = host && $('video');
  if (!best && v && v.videoWidth) {
    const r = frameInVideo(v);
    best = { c: V.makeCanvas(v.videoWidth, v.videoHeight), quad: lastQuad || [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }] };
    best.c.getContext('2d').drawImage(v, 0, 0);
  }
  if (!best) return null;
  // La carta è appena stata riconosciuta: finché resta lì, aspetta un fotogramma più nitido.
  const b = best, was = phase;
  b.taken = 1;
  for (let n = 0; n < 9 && !now && best === b && phase === was; n++) await wait(100);
  b.taken = 2;
  const { c: pic, quad } = b;
  if (best === b) { best = null; sharpest = Infinity; }
  return finish(pic, V.findFrom(pic, pic.width, pic.height, quad), c);
}
export async function finish(pic, quad, c) {
  const ref = c && await reference(c);
  if (ref) {
    const im = V.small(pic, pic.width, pic.height, 640), a = art.align(im, quad.map((p) => ({ x: p.x * im.k, y: p.y * im.k })), ref);
    if (a.score > 0.45 && a.score >= a.first) quad = a.quad.map((p) => ({ x: p.x / im.k, y: p.y / im.k }));
  }
  const out = V.warp(pic, pic.width, pic.height, quad);
  pic.width = 0;
  const flaw = V.flaw(V.small(out, out.width, out.height, 628), ref);
  if (ref) V.relight(out, ref);
  return Object.assign(V.enhance(out), { flaw });
}
async function reference(c) {
  if (!image(c)) return null; // immagini ufficiali spente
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
  await art.load().catch(() => {});
  if (host !== mine) return;
  const quad = (art.ready() && anyWay(pic)) || V.findAnywhere(pic, pic.width, pic.height);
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
