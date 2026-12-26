// Grafico a linea singola: una serie, un asse, tooltip al tocco e tabella dei dati.
const NS = 'http://www.w3.org/2000/svg';
const el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.append(e); return e; };
const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });

function ticks(lo, hi) {
  const raw = (hi - lo) / 3 || 1, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) * mag;
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(v);
  return out;
}

export function lineChart(host, data, fmt, label) {
  host.textContent = '';
  if (data.length < 2) {
    const p = document.createElement('p');
    p.className = 'empty-chart';
    p.textContent = data.length
      ? `Primo valore registrato il ${day(data[0].d)}. La linea parte dal secondo giorno in cui apri l'app.`
      : 'Ancora nessun valore registrato.';
    host.append(p);
    return;
  }
  const W = Math.max(260, host.clientWidth), H = 170, L = 6, R = 54, T = 12, B = 24;
  const t = data.map((p) => Date.parse(p.d)), vs = data.map((p) => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = (hi - lo) * 0.15 || hi * 0.1 || 1;
  lo = Math.max(0, lo - pad); hi += pad;
  const x = (i) => L + ((t[i] - t[0]) / (t[t.length - 1] - t[0] || 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `${label}: da ${fmt(vs[0])} a ${fmt(vs[vs.length - 1])}` });
  for (const v of ticks(lo, hi)) {
    el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }, svg);
    el('text', { x: W - R + 6, y: y(v) + 4, class: 'tick' }, svg).textContent = fmt(v, true);
  }
  el('text', { x: L, y: H - 6, class: 'tick' }, svg).textContent = day(data[0].d);
  el('text', { x: W - R, y: H - 6, class: 'tick', 'text-anchor': 'end' }, svg).textContent = day(data[data.length - 1].d);
  el('path', { d: data.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(''), class: 'line' }, svg);
  const hair = el('line', { y1: T, y2: H - B, class: 'hair', visibility: 'hidden' }, svg);
  const last = data.length - 1;
  const dot = el('circle', { r: 4.5, cx: x(last), cy: y(vs[last]), class: 'dot' }, svg);
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true;
  const show = (e) => {
    const px = ((e.clientX - svg.getBoundingClientRect().left) / svg.getBoundingClientRect().width) * W;
    let k = 0;
    for (let i = 1; i < data.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(k) - px)) k = i;
    hair.setAttribute('x1', x(k)); hair.setAttribute('x2', x(k)); hair.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x(k)); dot.setAttribute('cy', y(vs[k]));
    tip.hidden = false;
    tip.textContent = `${fmt(vs[k])} · ${day(data[k].d)}`;
    tip.style.left = `${Math.min(Math.max(x(k), 60), W - 60)}px`;
  };
  const hide = () => { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); dot.setAttribute('cx', x(last)); dot.setAttribute('cy', y(vs[last])); };
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('pointercancel', hide);
  const det = document.createElement('details');
  det.className = 'data';
  const sum = document.createElement('summary'); sum.textContent = 'Mostra i dati'; det.append(sum);
  const tab = document.createElement('table');
  for (const p of [...data].reverse().slice(0, 60)) {
    const r = tab.insertRow(); r.insertCell().textContent = day(p.d); r.insertCell().textContent = fmt(p.v);
  }
  det.append(tab);
  host.append(svg, tip, det);
}
