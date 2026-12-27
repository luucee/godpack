// OCR sul telefono: nessuna immagine esce dal dispositivo.
import Tesseract from '../vendor/tesseract.esm.min.js';
import { textCrop } from './vision.js';

const url = (p) => new URL(`../vendor/${p}`, import.meta.url).href;
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
let ready;

export function init() {
  if (!ready) {
    const core = WebAssembly.validate(SIMD) ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js';
    ready = Tesseract.createWorker('ita', 1, {
      workerPath: url('worker.min.js'), corePath: url(core), langPath: url('').replace(/\/$/, ''),
      workerBlobURL: false, cacheMethod: 'none', gzip: true,
    });
    ready.catch(() => { ready = null; });
  }
  return ready;
}

const NAME = [0.03, 0.022, 0.94, 0.1];
// Riquadri stretti sul numero: a sinistra nelle carte recenti, a destra in quelle fino a XY.
const LEFT = [0.12, 0.93, 0.25, 0.042];
const RIGHT = [0.72, 0.935, 0.25, 0.042];
// Expedition, Aquapolis, Skyridge e prime EX: numero a destra ma sopra il bordo.
const RIGHT_HIGH = [0.7, 0.895, 0.26, 0.05];
const hasNumber = (t) => /\d\s?[\/|\\]\s?[A-Z]{0,2}\d{2}|(SWSH|SM|XY|BW|HGSS|DP)\s?\d{2,3}|(SVP|MEP)\W/i.test(t);

async function text(w, canvas, psm) {
  await w.setParameters({ tessedit_pageseg_mode: String(psm), user_defined_dpi: '300' });
  const { data } = await w.recognize(canvas);
  canvas.width = canvas.height = 0;
  return data.text;
}

// Seconda lettura del titolo: zona più alta (Allenatore, Energia) e testo chiaro su scuro.
export async function readNameAgain(card) {
  const w = await init();
  // Allenatore d'epoca: il nome sta sotto la fascia «TRAINER», fino a un quinto della carta.
  const zone = [0.03, 0.025, 0.94, 0.135], low = [0.05, 0.145, 0.9, 0.085], mid = [0.17, 0.03, 0.6, 0.075];
  return [
    await text(w, textCrop(card, mid, 1.5), 7),
    await text(w, textCrop(card, mid, 1, true), 7),
    await text(w, textCrop(card, zone, 1.5), 6),
    await text(w, textCrop(card, low, 1), 7),
  ].join('\n');
}

export async function read(card, withName = true) {
  const w = await init();
  const name = withName ? await text(w, textCrop(card, NAME, 1), 11) : '';
  let bottom = await text(w, textCrop(card, LEFT, 2), 11);
  if (!hasNumber(bottom)) bottom += '\n' + await text(w, textCrop(card, RIGHT, 2), 11);
  if (!hasNumber(bottom)) bottom += '\n' + await text(w, textCrop(card, RIGHT_HIGH, 2), 11);
  if (!hasNumber(bottom)) bottom += '\n' + await text(w, textCrop(card, LEFT, 3), 6);
  if (!hasNumber(bottom)) bottom += '\n' + await text(w, textCrop(card, RIGHT, 3), 6);
  if (!hasNumber(bottom)) bottom += '\n' + await text(w, textCrop(card, LEFT, 2, true), 11);
  return { name, bottom };
}

// Ultimo tentativo sul numero: tutte le zone, più ingrandite e anche in negativo.
export async function readNumberAgain(card) {
  const w = await init(), out = [];
  for (const [zone, zoom, invert, psm] of [[LEFT, 3, false, 6], [RIGHT, 3, false, 6], [LEFT, 2.5, true, 11], [RIGHT, 2.5, true, 11], [RIGHT_HIGH, 3, false, 11]]) {
    out.push(await text(w, textCrop(card, zone, zoom, invert), psm));
  }
  return out.join('\n');
}
