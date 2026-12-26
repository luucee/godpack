// Fotocamera, cornice e riconoscimento.
import * as V from './vision.js';
import * as ocr from './ocr.js';
import { rank, isSure } from './match.js';
import { cards, image } from './catalog.js';

let stream, host, onResult, busy = false;
const $ = (s) => host.querySelector(s);
const say = (t) => { const m = host && $('.msg'); if (m) m.textContent = t; };
const HINT = 'Allinea la carta alla cornice, senza riflessi';

export function stop() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null; host = null; busy = false;
}

export async function start(el, cb) {
  host = el; onResult = cb;
  host.innerHTML = `<div class="cam"><video playsinline muted autoplay></video>
    <div class="frame"><i class="zone n"></i><i class="zone b"></i></div><p class="msg"></p>
    <div class="ctl"><label>Da foto<input type="file" accept="image/*" hidden></label>
    <button class="shot" aria-label="Riconosci la carta" disabled></button><button class="manual">Cerca</button></div></div>`;
  $('input').onchange = (e) => e.target.files[0] && fromFile(e.target.files[0]);
  $('.manual').onclick = () => onResult({ manual: true });
  $('.shot').onclick = shoot;
  layout();
  say('Avvio la fotocamera…');
  ocr.init().catch(() => {});
  const mine = host;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (host !== mine) { s.getTracks().forEach((t) => t.stop()); return; } // scheda cambiata nel frattempo
    stream = s;
    $('video').srcObject = s;
    await $('video').play();
    if (host !== mine) return;
    $('.shot').disabled = false;
    say(HINT);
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
  const w = Math.min(W * 0.84, ((H - 140) * 63) / 88), h = (w * 88) / 63;
  Object.assign($('.frame').style, { width: `${w}px`, height: `${h}px`, left: `${(W - w) / 2}px`, top: `${Math.max(40, (H - 92 - h) / 2 + 16)}px` });
}

// Dalla cornice sullo schermo ai pixel del video (object-fit: cover).
function frameInVideo(v) {
  const W = host.clientWidth, H = host.clientHeight, f = $('.frame');
  const k = Math.max(W / v.videoWidth, H / v.videoHeight);
  const ox = (v.videoWidth * k - W) / 2, oy = (v.videoHeight * k - H) / 2;
  return { x: (f.offsetLeft + ox) / k, y: (f.offsetTop + oy) / k, w: f.offsetWidth / k, h: f.offsetHeight / k };
}

async function grab(v, r) {
  const c = V.makeCanvas(v.videoWidth, v.videoHeight), g = c.getContext('2d');
  let best = -1;
  for (let i = 0; i < 4; i++) { // tieni il fotogramma più nitido
    const s = V.sharpness(v, v.videoWidth, v.videoHeight, r);
    if (s > best) { best = s; g.drawImage(v, 0, 0); }
    await new Promise((ok) => setTimeout(ok, 90));
  }
  return c;
}

async function shoot() {
  const v = $('video');
  if (busy || !v || !v.videoWidth) return;
  busy = true;
  const mine = host;
  $('.shot').disabled = true;
  $('.frame').classList.add('busy');
  try {
    let result = [], read = null;
    for (let n = 0; n < 2 && !isSure(result); n++) {
      say(n ? 'Riprovo, tieni ferma la carta…' : 'Leggo la carta…');
      const r = frameInVideo(v);
      const shot = await grab(v, r);
      const card = V.warp(shot, shot.width, shot.height, V.findNear(shot, shot.width, shot.height, r));
      shot.width = 0;
      const next = await identify(card, read); // il secondo scatto somma il testo del primo
      if (host !== mine) return;
      read = next.read;
      if (!result.length || isSure(next.result) || (next.result.length && next.result[0].score > result[0].score)) result = next.result;
    }
    onResult({ result });
    say(result.length ? HINT : 'Non l’ho riconosciuta. Più luce, niente riflessi.');
  } catch (e) {
    if (host === mine) say('Lettura non riuscita. Controlla la connessione al primo uso e riprova.');
  } finally {
    if (host === mine) { busy = false; $('.shot').disabled = false; $('.frame').classList.remove('busy'); }
  }
}

export async function identify(card, before) {
  const read = await ocr.read(card);
  if (before) { read.name += `\n${before.name}`; read.bottom += `\n${before.bottom}`; }
  let result = rank(cards, read, 20, 0.5);
  if (!result.length || !result[0].named || result[0].score < 1.5) {
    read.name += `\n${await ocr.readNameAgain(card)}`;
    result = rank(cards, read, 20, 0.5);
  }
  if (result.length && !isSure(result)) await compareArt(card, result);
  card.width = 0;
  result = result.filter((r) => r.score >= 0.75 && !(r.art < 0.4)).slice(0, 8);
  return { result, read };
}

// Spareggio tra candidate vicine confrontando l'illustrazione.
async function compareArt(card, result) {
  const mine = V.signature(card);
  await Promise.all(result.map(async (r) => {
    try {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      const loaded = new Promise((ok, no) => { im.onload = ok; im.onerror = no; setTimeout(no, 4000); });
      im.src = image(r.card);
      await loaded;
      r.art = V.similarity(mine, V.signature(im));
      r.score += 0.8 * Math.max(0, r.art);
    } catch (e) { /* offline o immagine assente: resta il punteggio del testo */ }
  }));
  result.sort((a, b) => b.score - a.score);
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
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  pic.className = 'still';
  host.innerHTML = `<div class="cam"><svg class="quad"><polygon/></svg><p class="msg">Trascina i punti sugli angoli della carta</p>
    <div class="ctl"><button class="again">Annulla</button><button class="go btn" style="width:150px">Riconosci</button></div></div>`;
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
  $('.again').onclick = () => start(host, onResult);
  $('.go').onclick = async () => {
    if (busy) return;
    busy = true; $('.go').disabled = true; say('Leggo la carta…');
    try {
      const { result } = await identify(V.warp(pic, pic.width, pic.height, quad));
      if (host !== mine) return;
      busy = false;
      const cb = onResult;
      start(host, cb);
      cb({ result });
    } catch (e) { busy = false; if (host === mine) { $('.go').disabled = false; say('Lettura non riuscita, riprova.'); } }
  };
}
