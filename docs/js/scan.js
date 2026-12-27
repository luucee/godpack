// Fotocamera: segue la carta dal vivo e scatta da sola appena è ferma e a fuoco. L'analisi avviene altrove.
import * as V from './vision.js';

let stream, host, on = {}, eye, timer, full, busy = false, paused = false;
let blank = true, armed, last, still, miss, since, prev, focusLog, reference = 0, changed;
const $ = (s) => host.querySelector(s);
const TICK = 60;
let said = '';
function say(t, tone = '') {
  const m = host && $('.msg');
  if (!m || said === t + tone) return;
  said = t + tone; m.textContent = t; m.dataset.tone = tone;
}

export function stop() {
  clearTimeout(timer);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (eye) eye.close();
  if (full) full.width = 0;
  stream = eye = full = null; host = null; busy = false; paused = false; said = '';
}
export function pause(p) { paused = p; if (host && p) outline(null); if (!p) { still = 0; since = 0; prev = null; } }

// on: { shot(canvas), better(canvas), manual(), tray() }
export async function start(el, handlers) {
  stop();
  host = el; on = handlers;
  armed = blank = true; last = null; still = miss = since = changed = 0; prev = null; focusLog = [];
  host.innerHTML = `<div class="cam"><video playsinline muted autoplay></video>
    <svg class="quad live"><polygon/></svg><div class="frame"></div><div class="flash"></div>
    <p class="msg" role="status"></p><div class="note"></div>
    <div class="ctl"><button class="tray" aria-label="Carte scansionate"></button>
    <button class="shot" aria-label="Scatta adesso" disabled></button>
    <span class="side"><label>Da foto<input type="file" accept="image/*" hidden></label><button class="manual">Cerca</button></span></div></div>`;
  $('input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) fromFile(f); };
  $('.manual').onclick = () => on.manual();
  $('.tray').onclick = () => on.tray();
  $('.shot').onclick = () => capture(true);
  layout();
  if (on.ready) on.ready();
  say('Avvio la fotocamera…');
  const mine = host;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
    if (host !== mine || stream) { s.getTracks().forEach((t) => t.stop()); return; } // scheda cambiata nel frattempo
    stream = s;
    $('video').srcObject = s;
    await $('video').play();
    if (host !== mine) return;
    eye = V.liveEye();
    full = V.makeCanvas(1, 1);
    $('.shot').disabled = false;
    tick();
  } catch (e) {
    if (host !== mine) return;
    const denied = e && e.name === 'NotAllowedError';
    const off = document.createElement('div');
    off.className = 'off';
    off.innerHTML = `<h2>Fotocamera non disponibile</h2><p>${denied
      ? 'Consenti l’accesso in Impostazioni › Safari › Fotocamera, poi riapri l’app.' : 'Apri l’app da un indirizzo https:// e riprova.'}
      Intanto puoi usare una foto o cercare la carta per nome.</p>`;
    $('.cam').insertBefore(off, $('.ctl'));
    say('');
  }
}

export function layout() {
  if (!host || !$('.frame')) return;
  const W = host.clientWidth, H = host.clientHeight;
  const w = Math.min(W * 0.84, ((H - 150) * 63) / 88), h = (w * 88) / 63;
  Object.assign($('.frame').style, { width: `${w}px`, height: `${h}px`, left: `${(W - w) / 2}px`, top: `${Math.max(42, (H - 100 - h) / 2 + 16)}px` });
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
function outline(quad, state = '') {
  const p = $('.quad.live polygon');
  if (!p) return;
  $('.cam').dataset.state = quad ? state : '';
  if (!quad) { p.setAttribute('points', ''); return; }
  const { k, ox, oy } = mapping($('video'));
  p.setAttribute('points', quad.map((c) => `${(c.x * k - ox).toFixed(1)},${(c.y * k - oy).toFixed(1)}`).join(' '));
}

function tick() {
  clearTimeout(timer);
  if (!host || !stream) return;
  const t0 = performance.now();
  if (!paused && !busy) look();
  timer = setTimeout(tick, Math.max(15, TICK - (performance.now() - t0)));
}

function look() {
  const v = $('video');
  if (!v || v.readyState < 2 || !v.videoWidth) return;
  const now = performance.now(), quad = eye.find(v, v.videoWidth, v.videoHeight, frameInVideo(v)), calm = eye.motion();
  if (!quad) {
    still = 0; since = 0; prev = null; focusLog.length = 0;
    if (++miss >= 6) { armed = blank = true; changed = 0; outline(null); say(miss < 70 ? 'Inquadra una carta' : 'Non vedo i bordi? Tocca il pulsante giallo'); }
    return;
  }
  miss = 0;
  const width = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
  const move = prev ? Math.max(...quad.map((c, i) => Math.hypot(c.x - prev[i].x, c.y - prev[i].y))) / width : 1;
  prev = quad;
  const sharp = eye.focus(v, quad);
  still = calm < 5 || (move < 0.02 && calm < 12) ? still + 1 : 0; // calm: il contorno può oscillare di qualche pixel, l'immagine no
  if (!since) since = now;
  const before = focusLog[focusLog.length - 1] || 0;
  focusLog.push(sharp);
  if (focusLog.length > 8) focusLog.shift();

  if (!armed) {
    outline(quad, 'done');
    if (last && now < last.until) {
      // Appena scattata: finché il fuoco migliora, sostituisce la foto già salvata con quella più nitida.
      if (still >= 1 && sharp > last.sharp * 1.15) {
        const card = cut(v, quad);
        last.sharp = sharp; last.print = eye.print(quad); last.card = V.signature(card);
        reference = Math.max(reference, sharp);
        on.better(card);
      }
      return;
    }
    // Carta diversa senza che l'inquadratura sia mai rimasta vuota.
    changed = last && still && V.similarity(eye.print(quad), last.print) < 0.8 ? changed + 1 : 0;
    if (changed < 3) return;
    armed = true; changed = 0; still = 0; since = now;
  }
  const settled = sharp >= 0.85 * Math.max(...focusLog) && sharp <= before * 1.12; // il fuoco non sta più salendo
  const good = still >= 2 && settled && sharp >= reference * 0.6;
  outline(quad, still ? 'lock' : 'seen');
  say(still ? 'Metto a fuoco…' : 'Tieni ferma la carta');
  // La prima volta non so quanto può essere nitida questa fotocamera: aspetta mezzo secondo in più.
  if ((good && move < 0.05 && (reference || still >= 9)) || (still >= 2 && now - since > 1400)) capture(false, quad, sharp);
}

function cut(v, quad) {
  full.width = v.videoWidth; full.height = v.videoHeight;
  full.getContext('2d').drawImage(v, 0, 0);
  const q = quad ? V.findFrom(full, full.width, full.height, quad) : V.findNear(full, full.width, full.height, frameInVideo(v));
  const card = V.enhance(V.warp(full, full.width, full.height, q));
  full.width = full.height = 1;
  return card;
}

function capture(byHand, quad = prev, sharp = 0) {
  const v = $('video');
  if (busy || !v || !v.videoWidth || !full) return;
  busy = true;
  const mine = host;
  outline(quad, 'done');
  say('Presa! Passa alla prossima', 'ok');
  const fl = $('.flash');
  fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on');
  full.width = v.videoWidth; full.height = v.videoHeight;
  full.getContext('2d').drawImage(v, 0, 0); // il fotogramma è quello di adesso, il resto può aspettare
  setTimeout(() => {
    if (host !== mine || !full) return;
    try {
      const q = quad ? V.findFrom(full, full.width, full.height, quad) : V.findNear(full, full.width, full.height, frameInVideo(v));
      const card = V.enhance(V.warp(full, full.width, full.height, q));
      full.width = full.height = 1;
      armed = false; changed = 0;
      const print = V.signature(card);
      const twice = !!last && V.similarity(print, last.card) > 0.93 && !byHand;
      last = { sharp: sharp || Infinity, until: performance.now() + 1500, card: print, print: quad ? eye.print(quad) : print };
      if (sharp) reference = reference ? reference * 0.7 + sharp * 0.3 : sharp;
      const same = twice && !blank; // la stessa carta, mai tolta: non è una seconda copia
      blank = false;
      if (same) card.width = 0; else on.shot(card, { dup: twice });
    } catch (e) { say('Foto non riuscita, riprova'); }
    busy = false;
  }, 30);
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
    <div class="ctl"><button class="again">Annulla</button><button class="go btn" style="width:150px">Usa questa</button></div></div>`;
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
  $('.go').onclick = () => {
    $('.go').disabled = true;
    const card = V.enhance(V.warp(pic, pic.width, pic.height, quad));
    pic.width = 0;
    back();
    handlers.shot(card, {});
  };
}
