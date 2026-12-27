import * as cat from './catalog.js';
import * as store from './store.js';
import * as pr from './prices.js';
import * as scan from './scan.js';
import * as photos from './photos.js';
import * as inbox from './inbox.js';
import * as sound from './sound.js';
import * as art from './art.js';
import * as multi from './multi.js';
import * as trust from './trust.js';
import { icon } from './icons.js';
import { VERSION, DATE } from './version.js';
import { small } from './vision.js';
import { lineChart } from './chart.js';
import { norm } from './match.js';

const view = document.getElementById('view'), sheet = document.getElementById('sheet'), shade = document.getElementById('shade');
const items = new Map(), wish = new Map();
let days = [], tab = 'home', openSet = null, busy = '', limit = 80;
const ui = { q: '', sort: 'added', filter: 'all', grid: localStorage.getItem('grid') === '1', setQ: '', missing: 'all' };
const COND = { MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' };
const LANG = { IT: 'Italiano', EN: 'Inglese', JP: 'Giapponese', FR: 'Francese', DE: 'Tedesco', ES: 'Spagnolo' };

/* ---------- utilità ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const eur = (n, short) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: short && n >= 100 ? 0 : 2, minimumFractionDigits: short && (n >= 100 || n % 1 === 0) ? 0 : 2 });
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const plural = (n, one, many) => `${n.toLocaleString('it-IT')} ${n === 1 ? one : many}`;
const num = (s) => { const n = parseFloat(String(s).replace(/\s|€/g, '').replace(',', '.')); return n >= 0 ? n : null; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
let toastT, toastEnd = null;
// undo: funzione per annullare; end: cosa fare quando non si può più.
function toast(t, undo, end, label = 'Annulla') {
  const el = document.getElementById('toast');
  clearTimeout(toastT);
  if (toastEnd) toastEnd();
  toastEnd = end || null;
  el.textContent = t; el.classList.add('on'); el.classList.toggle('act', !!undo);
  if (undo) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => { toastEnd = null; clearTimeout(toastT); el.classList.remove('on', 'act'); undo(); };
    el.append(b);
  }
  toastT = setTimeout(() => { el.classList.remove('on', 'act'); if (toastEnd) toastEnd(); toastEnd = null; }, undo ? 6000 : 2600);
}
// L'icona è sempre quella del catalogo; la tua foto si apre dalla scheda.
const thumb = (c, q = 'low', extra = '') => `<span class="thumb">${extra}${esc(c.num)}<img loading="lazy" crossorigin="anonymous" alt="" data-en="${c.it ? cat.image(c, q, 'en') : ''}" src="${cat.image(c, q)}"></span>`;
// Immagine italiana assente: prova quella inglese, poi resta il numero della carta.
document.addEventListener('error', (e) => {
  const i = e.target;
  if (i.tagName !== 'IMG') return;
  if (i.dataset.en) { i.src = i.dataset.en; i.dataset.en = ''; } else i.remove();
}, true);
function change(q) {
  if (!q || !q.trend || !q.avg30) return '';
  const p = (q.trend / q.avg30 - 1) * 100;
  if (Math.abs(p) < 0.5) return '<small>stabile</small>';
  return `<small class="${p > 0 ? 'up' : 'down'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}%</small>`;
}

/* ---------- modello ---------- */
const info = (it) => {
  const card = cat.byId.get(it.cid);
  if (!card) return null;
  const v = cat.variantOf(card, it.v), q = pr.quote(card, v);
  return { it, card, v, q, price: it.manual != null ? it.manual : q ? q.value : 0 };
};
const rows = () => [...items.values()].map(info).filter(Boolean);
function totals(rs) {
  const t = { value: 0, qty: 0, cost: 0, costed: 0, now: 0, before: 0, unpriced: 0 };
  for (const r of rs) {
    t.value += r.price * r.it.qty; t.qty += r.it.qty;
    if (!r.price) t.unpriced += r.it.qty;
    if (r.it.buy != null && r.price) { t.cost += r.it.buy * r.it.qty; t.costed += r.price * r.it.qty; }
    if (r.it.manual == null && r.q && r.q.avg30 && r.q.trend) { t.now += r.q.trend * r.it.qty; t.before += r.q.avg30 * r.it.qty; }
  }
  return t;
}
async function snapshot() {
  const t = totals(rows());
  if (!t.value && !days.length) return;
  const d = { d: today(), v: Math.round(t.value * 100) / 100, n: t.qty };
  days = days.filter((x) => x.d !== d.d).concat(d).sort((a, b) => (a.d < b.d ? -1 : 1));
  await store.put('days', d);
}
async function addItem(card, f) {
  const same = [...items.values()].find((i) => i.cid === card.id && i.v === f.v && i.cond === f.cond && i.lang === f.lang && i.buy === f.buy && i.manual == null && !i.note);
  const it = same ? { ...same, qty: same.qty + f.qty, photo: same.photo || f.photo } : { id: uid(), cid: card.id, added: new Date().toISOString(), note: '', manual: null, ...f };
  await store.put('items', it);
  items.set(it.id, it);
  if (wish.has(card.id)) { wish.delete(card.id); await store.del('wish', card.id); }
  await snapshot();
  return it;
}
async function updatePrices(force) {
  if (busy) return;
  const need = rows().filter((r) => force || pr.stale(r.card, r.v)).map((r) => r.card);
  for (const w of wish.keys()) { const c = cat.byId.get(w); if (c && (force || pr.stale(c, c.variants[0]))) need.push(c); }
  if (!need.length) return;
  if (!navigator.onLine) { if (force) toast('Sei offline: restano gli ultimi prezzi salvati'); return; }
  busy = 'Aggiorno i prezzi…'; status();
  const r = await pr.refresh(need, (d, n) => { busy = `Aggiorno i prezzi: ${d} di ${n}`; status(); });
  busy = '';
  await snapshot();
  if (tab !== 'scan' && document.activeElement.tagName !== 'INPUT') render(true); else status();
  if (r.failed) toast(`${plural(r.failed, 'carta non aggiornata', 'carte non aggiornate')}, riprovo alla prossima apertura`);
  else if (force) toast('Prezzi aggiornati');
}
const lastDate = () => rows().reduce((m, r) => (r.q && r.q.d > m ? r.q.d : m), '');
const statusText = () => { const d = lastDate(); return busy || (d ? `Prezzi Cardmarket del ${new Date(`${d}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}` : ''); };
function status() { const s = view.querySelector('#status'); if (s) s.textContent = statusText(); }

/* ---------- viste ---------- */
function render(keep) {
  const y = view.scrollTop;
  if (tab !== 'scan') { scan.stop(); multi.stop(); many = false; }
  document.querySelectorAll('#tabs button').forEach((b) => (b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  ({ home, sets: openSet ? oneSet : setList, scan: scanView, value, more })[tab]();
  view.scrollTop = keep ? y : 0;
}

function hero(t) {
  const diff = t.now - t.before, p = t.before ? (diff / t.before) * 100 : 0;
  return `<header class="hero"><h1>Valore della collezione</h1><p class="big">${eur(t.value)}</p>
    <p class="sub">${t.before ? `<span class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '▲' : '▼'} ${eur(Math.abs(diff))} (${Math.abs(p).toFixed(1).replace('.', ',')}%)</span> sulla media 30 giorni` : plural(t.qty, 'carta', 'carte')}</p>
    <p class="sub" id="status">${esc(statusText())}</p></header>`;
}

const FILTERS = { all: 'Tutte', dup: 'Doppioni', holo: 'Holo e reverse', rising: 'In salita', check: 'Versione da verificare', wish: 'Desideri' };
const FICON = { all: 'all', dup: 'copies', holo: 'shine', rising: 'up', check: 'ask', wish: 'heart' };
const SORTS = { added: 'Aggiunte di recente', value: 'Valore', change: 'Variazione', name: 'Nome', set: 'Set e numero' };
function filtered() {
  const q = norm(ui.q);
  let rs = rows().filter((r) => !q || norm(`${r.card.name} ${r.card.set.name} ${r.card.set.code} ${r.card.num} ${r.it.note}`).includes(q));
  const per = {};
  rs.forEach((r) => { per[r.card.id] = (per[r.card.id] || 0) + r.it.qty; });
  const ch = (r) => (r.q && r.q.avg30 && r.q.trend ? r.q.trend / r.q.avg30 : 1);
  if (ui.filter === 'dup') rs = rs.filter((r) => per[r.card.id] > 1);
  if (ui.filter === 'holo') rs = rs.filter((r) => !r.v.key.startsWith('normal'));
  if (ui.filter === 'check') rs = rs.filter((r) => r.it.chk);
  if (ui.filter === 'rising') rs = rs.filter((r) => ch(r) > 1.005);
  const by = {
    added: (a, b) => (a.it.added < b.it.added ? 1 : -1), value: (a, b) => b.price - a.price, change: (a, b) => ch(b) - ch(a),
    name: (a, b) => a.card.name.localeCompare(b.card.name, 'it'),
    set: (a, b) => (a.card.set === b.card.set ? a.card.set.cards.indexOf(a.card) - b.card.set.cards.indexOf(b.card) : a.card.set.date < b.card.set.date ? 1 : -1),
  };
  return rs.sort(by[ui.sort]);
}
const itemRow = (r) => `<div class="swipe" data-id="${esc(r.it.id)}"><button class="rm" data-act="remove" data-id="${esc(r.it.id)}" tabindex="-1" aria-hidden="true">${icon('trash')}Rimuovi</button><button class="item" data-act="item" data-id="${esc(r.it.id)}">${thumb(r.card)}<span class="mid"><b>${esc(r.card.name)}</b>
  <small>${esc(r.card.set.name)} · ${esc(cat.printed(r.card))}</small><small>${r.it.chk ? '<em>Versione?</em> ' : ''}${esc(cat.variantLabel(r.v.key))} · ${r.it.cond} · ${r.it.lang}</small></span>
  <span class="end">${r.price ? eur(r.price) : '<span class="mute">n.d.</span>'}${r.it.manual != null ? '<small>tuo prezzo</small>' : change(r.q)}${r.it.qty > 1 ? ` <span class="qty">×${r.it.qty}</span>` : ''}</span></button></div>`;
const cell = (c, own, foot, act = 'card') => `<button class="cell ${own ? '' : 'miss'}" data-act="${act}" data-id="${esc(c.id)}">${thumb(c, 'low', own > 1 ? `<i class="badge">${own}</i>` : '')}<span>${esc(c.name)}</span><span class="mute">${foot}</span></button>`;

function listHtml() {
  if (ui.filter === 'wish') {
    const cs = [...wish.keys()].map((id) => cat.byId.get(id)).filter(Boolean);
    return cs.length ? `<div class="grid">${cs.map((c) => { const q = pr.quote(c, c.variants[0]); return cell(c, 1, q ? eur(q.value) : 'n.d.'); }).join('')}</div>`
      : `<div class="empty">${icon('heart')}<h2>Nessun desiderio</h2><p>Apri una carta che ti manca dalla scheda Set e tocca «Aggiungi ai desideri».</p></div>`;
  }
  const rs = filtered();
  if (!rs.length) return '<div class="empty"><p>Nessuna carta corrisponde.</p></div>';
  const cut = rs.slice(0, limit);
  return (ui.grid ? `<div class="grid">${cut.map((r) => cell(r.card, r.it.qty, r.price ? eur(r.price) : 'n.d.', 'item').replace(`data-id="${esc(r.card.id)}"`, `data-id="${esc(r.it.id)}"`)).join('')}</div>`
    : `<div class="list">${cut.map(itemRow).join('')}</div>`)
    + (rs.length > limit ? `<div class="empty"><button class="btn alt" data-act="morerows">Mostra altre ${Math.min(80, rs.length - limit)}</button></div>` : '');
}
function home() {
  if (!items.size && !wish.size) {
    view.innerHTML = `${hero(totals([]))}<div id="todo">${todoHtml()}</div><div class="empty">${icon('book')}<h2>Il raccoglitore è vuoto</h2><p>Inquadra la prima carta: la riconosco tra ${cat.cards.length.toLocaleString('it-IT')} carte.</p><button class="btn" data-tab="scan">${icon('camera')}Scansiona una carta</button><button class="btn alt" data-act="search">${icon('find')}Cerca per nome</button></div>`;
    return;
  }
  view.innerHTML = `${hero(totals(rows()))}<div id="todo">${todoHtml()}</div><div class="tools"><div class="row"><label class="seek">${icon('find')}<input class="search" id="q" type="search" placeholder="Cerca nella collezione" aria-label="Cerca nella collezione" value="${esc(ui.q)}" autocomplete="off"></label>
    <button class="sq" data-act="grid" aria-label="${ui.grid ? 'Mostra come elenco' : 'Mostra come griglia'}">${icon(ui.grid ? 'list' : 'all')}</button></div>
    <div class="chips">${Object.entries(FILTERS).map(([k, v]) => `<button class="chip" data-act="filter" data-id="${k}" aria-pressed="${ui.filter === k}">${icon(FICON[k])}${v}</button>`).join('')}</div>
    ${ui.filter === 'wish' ? '' : `<div class="row sorter">${icon('sort')}<select id="sort" aria-label="Ordina">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`}</div>
    <div id="rows">${listHtml()}</div>`;
  view.querySelector('#q').oninput = (e) => { ui.q = e.target.value; limit = 80; view.querySelector('#rows').innerHTML = listHtml(); };
  const s = view.querySelector('#sort');
  if (s) s.onchange = () => { ui.sort = s.value; view.querySelector('#rows').innerHTML = listHtml(); };
}

function owned() { const m = new Map(); for (const i of items.values()) m.set(i.cid, (m.get(i.cid) || 0) + i.qty); return m; }
function setList() {
  const own = owned(), count = new Map();
  for (const id of own.keys()) { const c = cat.byId.get(id); if (c) count.set(c.set, (count.get(c.set) || 0) + 1); }
  const html = () => {
    const q = norm(ui.setQ);
    const list = cat.sets.filter((s) => !q || norm(`${s.name} ${s.code} ${s.serieName}`).includes(q)).sort((a, b) => (count.has(b) ? 1 : 0) - (count.has(a) ? 1 : 0));
    return list.length ? list.map((s) => { const n = count.get(s) || 0; return `<button class="item" data-act="set" data-id="${esc(s.id)}"><span class="mid"><b>${esc(s.name)}</b><small>${esc(s.serieName)} · ${s.date.slice(0, 4)}${s.code ? ` · ${esc(s.code)}` : ''}</small>${n ? `<div class="bar"><i style="width:${(n / s.cards.length) * 100}%"></i></div>` : ''}</span><span class="end">${n}<span class="mute"> / ${s.cards.length}</span></span></button>`; }).join('') : '<div class="empty"><p>Nessun set trovato.</p></div>';
  };
  view.innerHTML = `<div class="title"><h1>Set</h1></div><div class="tools"><label class="seek">${icon('find')}<input class="search" type="search" placeholder="Nome o sigla del set" aria-label="Cerca un set" value="${esc(ui.setQ)}" autocomplete="off"></label></div><div class="list">${html()}</div>`;
  view.querySelector('input').oninput = (e) => { ui.setQ = e.target.value; view.querySelector('.list').innerHTML = html(); };
}
function oneSet() {
  const s = openSet, own = owned(), n = s.cards.filter((c) => own.has(c.id)).length;
  const list = s.cards.filter((c) => ui.missing === 'all' || (ui.missing === 'own') === own.has(c.id));
  view.innerHTML = `<div class="title" style="padding-bottom:0"><button class="back" data-act="sets">‹ Set</button></div>
    <div style="padding:0 16px"><h1 style="font-size:24px">${esc(s.name)}</h1><p class="mute">${n} di ${s.cards.length} carte · ${n && n / s.cards.length < 0.01 ? 'meno dell’1' : Math.floor((n / s.cards.length) * 100)}%</p><div class="bar"><i style="width:${(n / s.cards.length) * 100}%"></i></div></div>
    <div class="chips" style="margin:12px 0 0">${[['all', 'Tutte'], ['miss', 'Mancanti'], ['own', 'Possedute']].map(([k, l]) => `<button class="chip" data-act="missing" data-id="${k}" aria-pressed="${ui.missing === k}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="grid">${list.map((c) => cell(c, own.get(c.id) || 0, esc(cat.printed(c)))).join('')}</div>` : `<div class="empty"><p>${ui.missing === 'own' ? 'Non hai ancora carte di questo set.' : 'Set completo!'}</p></div>`}`;
}

let many = false; // schermata «più carte insieme»
let attach = null, pick = null, lastAdd = null; // attach: voce della collezione a cui stai facendo la foto
const recent = []; // aggiunte in questa sessione
function scanView() {
  view.innerHTML = '';
  pick = null;
  if (many && !attach) return manyView();
  multi.stop();
  const target = attach && items.get(attach) ? cat.byId.get(items.get(attach).cid) : null;
  scan.start(view, {
    target, ready: tray, change: panel, add: addScanned, tray: inboxSheet, manual: searchSheet, many: () => { sound.wake(); many = true; scan.stop(); scanView(); },
    file: (found, make, r) => { if (found.length) addSheet(found[0], { alts: found.slice(1), scan: { make, clues: r.clues, cand: found.map((c) => c.id) } }); else { openSheet('', ''); ctxScan = { make }; searchSheet(); toast('Non la riconosco: cercala per nome'); } },
  });
}
const STEPS = ['Inquadra', 'Riconosco', 'Aggiungi'];
const HINTS = {
  search: ['Metti la carta nella cornice', 'Ne hai tante? Tocca la griglia in alto'], read: ['Tienila ferma un attimo', 'Confronto il disegno con 21.000 carte'],
};
function panel(phase, card, list) {
  const box = view.querySelector('.info'), add = view.querySelector('.add');
  if (!box) return;
  if (phase === 'search' || phase === 'read') {
    const [a, b] = HINTS[phase];
    pick = null;
    box.innerHTML = `<ol class="steps">${STEPS.map((t, i) => `<li class="${i < (phase === 'read' ? 1 : 0) ? 'done' : i === (phase === 'read' ? 1 : 0) ? 'now' : ''}">${t}</li>`).join('')}</ol><p class="hint"><b>${a}</b><br>${b}</p>`;
  } else if (phase === 'choose') {
    pick = null;
    box.innerHTML = `<div class="picks">${list.slice(0, 6).map((c) => `<button data-act="pick" data-id="${esc(c.id)}">${thumb(c)}<small>${esc(c.set.name)}<br>${esc(cat.printed(c))}</small></button>`).join('')}</div>`;
  } else {
    if (!pick || pick.card !== card) { const g = scan.verdict(); pick = { card, v: card.variants[0].key, p: g && g.first === card ? card.twins ? 0 : trust.score(g.clues) : 0 }; }
    const n = owned().get(card.id) || 0, q = pr.quote(card, cat.variantOf(card, pick.v)), done = phase === 'added';
    box.innerHTML = `<div class="hit ${done ? 'done' : ''}">${thumb(card).replace(' loading="lazy"', '')}<div class="mid"><b>${esc(card.name)}</b><small>${esc(card.set.name)} · ${esc(cat.printed(card))}</small>
      <small>${done ? '<span class="yes">✓ Aggiunta</span> · ' : pick.p ? `${percent(pick.p)} · ` : ''}${n ? `ne hai ${n}` : wish.has(card.id) ? 'è nei tuoi desideri' : 'nuova per te'}</small></div>
      <div class="end"><strong>${q ? eur(q.value) : pr.stale(card, cat.variantOf(card, pick.v)) && navigator.onLine ? '…' : 'n.d.'}</strong>${done ? '<button data-act="undo">Annulla</button>' : `<button data-act="wrong">Non è lei?</button>`}</div></div>
      ${card.variants.length > 1 ? `<div class="vers">${card.variants.map((v) => `<button data-act="vers" data-id="${esc(v.key)}" aria-pressed="${v.key === pick.v}">${esc(cat.variantLabel(v.key))}</button>`).join('')}</div>` : ''}`;
    if (!pick.asked && navigator.onLine && pr.stale(card, cat.variantOf(card, pick.v))) {
      pick.asked = true;
      pr.fetchCard(card).catch(() => {}).then(() => { if (scan.current() === card && pick && pick.card === card) panel(view.querySelector('.cam')?.dataset.phase, card, []); snapshot(); });
    }
  }
  add.textContent = attach ? 'Salva la foto' : phase === 'added' ? 'Aggiungi un’altra' : 'Aggiungi';
}
// Risposta immediata al tocco; la foto si prepara e si salva subito dopo.
async function addScanned() {
  const card = scan.current();
  if (!card || !pick) return;
  view.querySelector('.add').disabled = true;
  try {
    if (attach) {
      const it = items.get(attach);
      attach = null;
      sound.play('add');
      await keepPhoto(it.id, await scan.photo(card), true);
      tab = 'home'; render(); itemSheet(it.id); showMine(it.id);
      return;
    }
    const shot = scan.photo(card), f = { v: pick.v, cond: DEF.cond, lang: DEF.lang, qty: 1, buy: null, ...judged(scan.verdict(), card) };
    const had = new Set(items.keys()), it = await addItem(card, f);
    lastAdd = { id: it.id, created: !had.has(it.id) };
    recent.splice(0, recent.length, it.id, ...recent.filter((x) => x !== it.id));
    fly(card);
    scan.added(); panel('added', card, []); tray();
    shot.then((c) => keepPhoto(it.id, c, false)).catch(() => toast('Carta aggiunta, ma la foto non è stata salvata'));
  } catch (e) { toast('Salvataggio non riuscito: memoria piena?'); const b = view.querySelector('.add'); if (b) b.disabled = false; }
}
// Hai visto la carta e premuto «Aggiungi»: è una conferma, o una correzione se il primo nome proposto era un altro.
function judged(g, card) {
  if (!g || !g.clues) return { seen: true };
  const ok = g.first === card;
  if (!card.twins && !g.first.twins) trust.learn(uid(), g.clues, ok);
  return ok ? { clues: g.clues, seen: true } : { seen: true };
}
const percent = (p) => `${Math.min(99, Math.round(p * 100))}%`;
async function keepPhoto(itemId, canvas, replace) {
  const it = items.get(itemId);
  if (!canvas) return;
  if (!it || (it.photo && !replace)) { canvas.width = 0; return; } // seconda copia: resta la prima foto
  const id = uid(), old = it.photo;
  await photos.save(id, canvas);
  if (it.seen) learnLook(it.cid, canvas);
  canvas.width = 0;
  const now = items.get(itemId);
  if (!now) return photos.remove(id); // annullata nel frattempo
  const up = { ...now, photo: id };
  items.set(itemId, up);
  await store.put('items', up);
  await photos.remove(old);
}
// Carta senza immagine nel catalogo: da adesso la tua foto confermata fa da riferimento.
function learnLook(cid, canvas) { const c = cat.byId.get(cid); if (c && art.ready()) art.teach(c, small(canvas, canvas.width, canvas.height, 400)); }
async function learnPhoto(cid, photo) {
  const c = cat.byId.get(cid);
  if (!photo || !c) return;
  try { await art.load(); if (art.known(cat.cards.indexOf(c))) return; const k = await photos.canvas(photo); if (k) { learnLook(cid, k); k.width = 0; } } catch (e) { /* riproverà con la prossima foto */ }
}

/* ---- più carte insieme ---- */
let photoJob = Promise.resolve(), batch = null, lastPage = []; // batch: ciò che ha inserito l'ultima foto, per annullare
function manyView() {
  batch = null;
  multi.start(view, { one: () => { many = false; multi.stop(); scanView(); }, tray: inboxSheet, ready: tray, done: pageDone }, scan.ICON);
}
async function pageDone(found, pic, places) {
  const box = view.querySelector('.info'), ctl = view.querySelector('.ctl'), good = found.filter((f) => f.card);
  const again = (t) => { ctl.innerHTML = `<button class="tray"></button><button class="add next">${t}</button>`; tray(); ctl.querySelector('.tray').onclick = inboxSheet; ctl.querySelector('.next').onclick = manyView; };
  if (!good.length) { box.innerHTML = '<p class="hint"><b>Non ho trovato carte</b><br>Riempi i riquadri, evita i riflessi e riprova.</p>'; return again('Riprova'); }
  const ids = good.map((f) => f.card.id), same = ids.filter((id) => lastPage.includes(id)).length;
  if (same > 1 && same >= ids.length * 0.6) {
    const ok = await new Promise((r) => {
      box.innerHTML = '<p class="hint"><b>Sembra la pagina di prima</b><br>Le aggiungo di nuovo come doppioni?</p>';
      ctl.innerHTML = '<button class="btn alt half" data-r="0">No, scarta</button><button class="add half" data-r="1">Sì, aggiungi</button>';
      ctl.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => r(b.dataset.r === '1'); });
    });
    if (!ok) return manyView();
  }
  lastPage = ids;
  batch = { items: [], scans: [] };
  const mine = batch, live = () => view.contains(box), todo = [];
  ctl.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  let worth = 0;
  try {
    for (const f of good) {
      const cand = f.list.map((x) => x.id);
      if (f.auto) {
        const had = new Set(items.keys()), v = f.card.variants;
        const it = await addItem(f.card, { v: v[0].key, cond: DEF.cond, lang: DEF.lang, qty: 1, buy: null, clues: f.clues, cand, seen: false, ...(v.length > 1 ? { chk: true } : {}) });
        mine.items.push(it.id);
        recent.splice(0, recent.length, it.id, ...recent.filter((x) => x !== it.id));
        if (!had.has(it.id)) todo.push({ f, item: it.id });
        worth += info(it).price;
      } else {
        const id = uid();
        await inbox.add({ id, at: Date.now(), state: 'ask', cand, clues: f.clues });
        mine.scans.push(id);
        todo.push({ f, scan: id });
      }
    }
  } catch (e) { toast('Qualche carta non è stata salvata: memoria piena?'); }
  // Le foto si ritagliano e si salvano in sottofondo, mentre passi alla pagina dopo.
  photoJob = photoJob.then(async () => {
    let n = 0;
    for (const { f, item, scan: id } of todo) {
      if (live()) { const w = view.querySelector('.work'); if (w) w.textContent = `Salvo le foto: ${++n} di ${todo.length}`; }
      try {
        const { c, quad } = multi.piece(pic, f.quad), photo = await scan.finish(c, quad, f.card);
        if (item) await keepPhoto(item, photo, false);
        else if (inbox.scans.has(id) || [...items.values()].some((x) => x.photo === id)) { await photos.save(id, photo); inboxChanged(); }
        photo.width = 0;
      } catch (e) { /* la carta resta, senza foto */ }
      await new Promise((r) => setTimeout(r, 30));
    }
    const w = live() && view.querySelector('.work');
    if (w) w.textContent = todo.length ? 'Foto salvate' : '';
    // A schermo resta una copia piccola: quella intera occupa troppa memoria.
    if (live() && pic.isConnected) { const s = document.createElement('canvas'), w = parseFloat(pic.style.width), h = parseFloat(pic.style.height); s.width = w * 1.5; s.height = h * 1.5; s.getContext('2d').drawImage(pic, 0, 0, s.width, s.height); s.className = pic.className; s.style.cssText = pic.style.cssText; pic.replaceWith(s); }
    pic.width = 0;
  });
  if (!live()) return;
  const a = mine.items.length, q = mine.scans.length, none = places - good.length;
  box.innerHTML = `<p class="hint"><b>${a ? `${plural(a, 'carta aggiunta', 'carte aggiunte')}${worth ? ` · ${eur(worth)}` : ''}` : 'Servono le tue conferme'}</b><br>${[q ? `${q} da confermare` : '', none ? `${plural(none, 'posto vuoto o non riconosciuto', 'posti vuoti o non riconosciuti')}` : ''].filter(Boolean).join(' · ') || 'Tutte riconosciute'}${todo.length ? '<br><small class="work">Salvo le foto…</small>' : ''}</p>
    <div class="vers">${q ? `<button data-act="inbox" aria-pressed="true">${icon('check')}Conferma ora</button>` : ''}<button data-act="undopage">${icon('undo')}Annulla questa pagina</button></div>`;
  again('Prossima pagina');
  sound.play(q ? 'doubt' : 'add');
  updatePrices();
}
async function undoPage() {
  const b = batch;
  batch = null; lastPage = [];
  if (!b) return;
  for (const id of b.items) {
    const it = items.get(id);
    if (!it) continue;
    if (it.qty > 1) { const up = { ...it, qty: it.qty - 1 }; items.set(id, up); await store.put('items', up); } else { items.delete(id); await store.del('items', id); await photos.remove(it.photo); recent.splice(recent.indexOf(id), 1); }
  }
  for (const id of b.scans) if (inbox.scans.has(id)) await inbox.discard(id);
  await snapshot();
  sound.play('undo');
  manyView();
}
async function undoAdd() {
  const it = lastAdd && items.get(lastAdd.id);
  if (!it) return;
  if (it.qty > 1) { const up = { ...it, qty: it.qty - 1 }; items.set(it.id, up); await store.put('items', up); } else {
    items.delete(it.id); await store.del('items', it.id); await photos.remove(it.photo);
    recent.splice(recent.indexOf(it.id), 1);
  }
  lastAdd = null;
  sound.play('undo');
  await snapshot();
  scan.removed(); tray();
}
// La carta vola nel vassoio.
function fly(card) {
  const from = view.querySelector('.hit .thumb'), to = view.querySelector('.tray');
  if (!from || !to || !from.animate || !from.querySelector('img')?.naturalWidth || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const a = from.getBoundingClientRect(), f = view.querySelector('.frame').getBoundingClientRect(), b = to.getBoundingClientRect(), g = from.cloneNode(true);
  g.className = 'thumb ghost';
  Object.assign(g.style, { left: `${f.left + f.width / 2 - 60}px`, top: `${f.top + f.height / 2 - 84}px` });
  document.body.append(g);
  const dx = b.left + b.width / 2 - (f.left + f.width / 2), dy = b.top + b.height / 2 - (f.top + f.height / 2);
  g.animate([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.25 }, { transform: `translate(${dx}px,${dy}px) scale(.3) rotate(-8deg)`, opacity: 0.9 }], { duration: 520, easing: 'cubic-bezier(.4,0,.3,1)' }).onfinish = () => {
    g.remove();
    to.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 240 });
  };
}
function tray() {
  const b = view.querySelector('.tray');
  if (!b) return;
  const r = recent.map((id) => items.get(id)).filter(Boolean), c = r[0] && cat.byId.get(r[0].cid);
  b.innerHTML = `${c ? thumb(c) : ''}${inbox.toConfirm().length ? `<i class="badge ask">${inbox.toConfirm().length}</i>` : r.length ? `<i class="badge">${r.length}</i>` : ''}`;
  b.setAttribute('aria-label', `Aggiunte in questa sessione: ${r.length}. Da confermare: ${inbox.toConfirm().length}`);
}
function inboxChanged() {
  if (sheetKind === 'inbox') inboxSheet(true);
  const b = view.querySelector('#todo');
  if (b) b.innerHTML = todoHtml();
  tray();
}
const todoHtml = () => { const n = inbox.toConfirm().length; return n ? `<button class="todo" data-act="inbox">${icon('ask')}<b>${plural(n, 'carta da confermare', 'carte da confermare')}</b><span>Apri ›</span></button>` : ''; };
const sureness = (s) => { const c = cat.byId.get(s.cand[0]); return s.clues && c ? (c.twins ? Math.min(0.5, trust.score(s.clues)) : trust.score(s.clues)) : 0; };
function scanRow(s) {
  const c = cat.byId.get(s.cand[0]), p = sureness(s), id = esc(s.id);
  if (!(p >= 0.15) && !(c && c.twins)) return `<div class="swipe" data-id="${id}"><button class="rm" data-act="remove" data-id="${id}" tabindex="-1" aria-hidden="true">${icon('trash')}Elimina</button><div class="item duo"><button class="open" data-act="scan" data-id="${id}"><span class="thumb"><img data-photo="${id}" alt=""></span><span class="mid"><b>Non riconosciuta</b><small>Tocca per scegliere o cercarla</small></span></button><span class="end mute">›</span></div></div>`;
  const text = `<b>${esc(c.name)}?</b><small>${esc(c.set.name)} · ${esc(cat.printed(c))}</small><small>${c.twins ? 'originale o ristampa?' : `affidabilità ${percent(p)}`}</small>`;
  return `<div class="swipe" data-id="${id}"><button class="rm" data-act="remove" data-id="${id}" tabindex="-1" aria-hidden="true">${icon('trash')}Elimina</button><div class="item duo"><button class="open" data-act="scan" data-id="${id}"><span class="thumb"><img data-photo="${id}" alt=""></span>${thumb(c)}<span class="mid">${text}</span></button>
    ${!c.twins ? `<button class="yes" data-act="itis" data-id="${id}" aria-label="Conferma ${esc(c.name)}">È lei</button>` : '<span class="end mute">›</span>'}</div></div>`;
}
// Conferma con un tocco dalla lista.
async function confirmScan(id) {
  const s = inbox.scans.get(id), c = s && cat.byId.get(s.cand[0]);
  if (!c) return;
  const it = await addItem(c, { v: c.variants[0].key, cond: DEF.cond, lang: DEF.lang, qty: 1, buy: null, photo: id, clues: s.clues, seen: true, ...(c.variants.length > 1 ? { chk: true } : {}) });
  trust.learn(id, s.clues, true);
  learnPhoto(c.id, id);
  recent.splice(0, recent.length, it.id, ...recent.filter((x) => x !== it.id));
  sound.play('add');
  await inbox.take(id);
  toast(`${c.name} confermata`);
  if (tab !== 'scan') render(true); else tray();
}
function inboxSheet(keep) {
  const y = keep === true ? sheet.scrollTop : 0, ask = inbox.toConfirm(), done = recent.map((id) => items.get(id)).filter(Boolean).map(info).filter(Boolean);
  const sec = (h, l) => (l.length ? `${h ? `<h3 class="sec">${h}</h3>` : ''}<div class="list bleed">${l.join('')}</div>` : '');
  openSheet(`${head(ask.length ? 'Da confermare' : 'Aggiunte adesso')}
    ${sec('', ask.map(scanRow))}${ask.length ? `<p class="mute" style="margin:8px 0 14px">Sopra il ${percent(trust.limit())} le carte entrano da sole. La soglia si adatta alle tue conferme.</p>` : ''}
    ${done.length ? `${ask.length ? '<h3 class="sec">Aggiunte adesso</h3>' : ''}<p class="mute">${plural(done.length, 'carta', 'carte')}, ${eur(done.reduce((t, r) => t + r.price, 0))}</p>${sec('', done.map(itemRow))}` : ''}
    ${ask.length + done.length ? '' : '<div class="empty"><p>Le carte che aggiungi scansionando compaiono qui.</p></div>'}`, 'inbox');
  sheet.scrollTop = y;
}
function scanSheet(id) {
  const s = inbox.scans.get(id);
  if (!s) return inboxSheet();
  const cs = s.cand.map((c) => cat.byId.get(c)).filter(Boolean);
  if (cs.length) return addSheet(cs[0], { alts: cs.slice(1), scan: s });
  openSheet(`${head('Non riconosciuta')}<button class="big" data-act="zoom" data-id="${esc(id)}"><img data-photo="${esc(id)}" data-full="1" alt="La tua foto"></button>
    <div class="stack"><button class="btn" data-act="search">${icon('find')}Cercala a mano</button><button class="btn warn" data-act="discard" data-id="${esc(id)}">${icon('trash')}Elimina la foto</button></div>`);
  ctxScan = s;
}
const nextScan = () => (inbox.toConfirm().length ? inboxSheet() : closeSheet());

function value() {
  const rs = rows(), t = totals(rs);
  if (!rs.length) { view.innerHTML = `${hero(t)}<div class="empty"><h2>Ancora nessun valore</h2><p>Aggiungi una carta e qui vedrai l'andamento.</p></div>`; return; }
  const gain = t.costed - t.cost, top = [...rs].sort((a, b) => b.price - a.price).slice(0, 5).filter((r) => r.price);
  const mov = rs.filter((r) => r.it.manual == null && r.q && r.q.avg30 && r.q.trend >= 0.5).map((r) => ({ r, p: r.q.trend / r.q.avg30 - 1 })).filter((m) => Math.abs(m.p) >= 0.005).sort((a, b) => Math.abs(b.p) - Math.abs(a.p)).slice(0, 5).map((m) => m.r);
  const sec = (i, h, l) => (l.length ? `<section class="pane flush"><h2>${icon(i)}${h}</h2>${l.map(itemRow).join('')}</section>` : '');
  view.innerHTML = `${hero(t)}<section class="pane"><h2>${icon('up')}Andamento</h2><div class="chart" id="chart"></div></section>
    ${t.cost ? `<section class="pane"><h2>${icon('euro')}Guadagno potenziale</h2><p><b class="${gain >= 0 ? 'up' : 'down'}">${gain >= 0 ? '▲' : '▼'} ${eur(Math.abs(gain))}</b> su ${eur(t.cost)} spesi</p><p class="mute">Conta solo le carte con un prezzo d'acquisto e un valore attuale.</p></section>` : ''}
    ${sec('refresh', 'Si muovono di più', mov)}${sec('star', 'Le più preziose', top)}
    <section class="pane"><button class="btn alt" data-act="refresh" style="margin:0">${icon('refresh')}Aggiorna i prezzi ora</button><p class="mute">${t.unpriced ? `${plural(t.unpriced, 'carta senza prezzo', 'carte senza prezzo')}. ` : ''}Il prezzo è la tendenza Cardmarket: mescola tutte le lingue e le condizioni. Per una carta italiana di pregio controlla le offerte e imposta il tuo prezzo.</p></section>`;
  lineChart(view.querySelector('#chart'), days.map((d) => ({ d: d.d, v: d.v })), eur, 'Valore della collezione');
}

function more() {
  const own = items.size, st = trust.stats(), lim = { en: 0, nocm: 0, shared: 0 };
  for (const c of cat.cards) { if (!c.it) lim.en++; const ids = c.variants.map((v) => v.cm); if (!ids.some(Boolean)) lim.nocm++; else if (new Set(ids).size < ids.length) lim.shared++; }
  view.innerHTML = `<div class="title"><h1>Altro</h1></div>
    <section class="pane"><h2>${icon('save')}Copia di sicurezza</h2><p class="mute">Collezione e foto vivono solo su questo iPhone. Salva una copia ogni tanto in File o iCloud.</p>
      <button class="btn" data-act="backup" ${own || wish.size ? '' : 'disabled'}>${icon('save')}Salva una copia con le foto</button><button class="btn alt" data-act="backupdata" ${own || wish.size ? '' : 'disabled'}>${icon('save')}Salva solo i dati (file piccolo)</button><label class="btn alt">${icon('load')}Ripristina una copia<input type="file" hidden id="restore"></label></section>
    <section class="pane"><h2>${icon('table')}Inventario</h2><p class="mute">Esporta l'elenco per Excel o Numbers.</p><button class="btn alt" data-act="csv" ${own ? '' : 'disabled'}>${icon('table')}Esporta CSV</button></section>
    <section class="pane"><h2>${icon('euro')}Prezzi</h2><p class="mute">Guida prezzi giornaliera di Cardmarket, letta tramite TCGdex. Si aggiorna da sola quando apri l'app.</p><button class="btn alt" data-act="refresh">${icon('refresh')}Aggiorna i prezzi ora</button></section>
    <section class="pane"><h2>${icon('eye')}Riconoscimento</h2><p class="mute">Nella scansione multipla una carta entra da sola se l’affidabilità supera il <b>${percent(trust.limit())}</b>, altrimenti te la faccio confermare. ${st.right + st.wrong ? `Ho imparato da ${plural(st.right, 'conferma', 'conferme')} e ${plural(st.wrong, 'correzione', 'correzioni')}.` : 'La soglia si adatta alle tue conferme e correzioni.'}</p>
      <button class="btn alt" data-act="inbox">${icon('check')}Da confermare (${inbox.toConfirm().length})</button>${st.right + st.wrong ? `<button class="btn alt" data-act="forget">${icon('undo')}Azzera l’apprendimento</button>` : ''}</section>
    <section class="pane"><h2>${icon('book')}Limiti del catalogo</h2><p class="mute">Carte e immagini vengono da TCGdex, un archivio libero curato da volontari. Non è completo:</p>
      <ul class="facts"><li><b id="noimg">…</b> non hanno immagine: le riconosco solo leggendo nome e numero. Mancano soprattutto promo, Trionfo dei Draghi, kit per principianti, McDonald’s e parte di Aquapolis e Skyridge.</li>
      <li><b>${plural(lim.en, 'carta', 'carte')}</b> sono presenti solo in inglese: spesso non sono mai uscite in italiano, a volte manca la traduzione.</li>
      <li><b>${plural(lim.nocm, 'carta', 'carte')}</b> non sono collegate a Cardmarket: il prezzo resta «n.d.».</li>
      <li><b>${plural(lim.shared, 'carta', 'carte')}</b> hanno versioni diverse sotto lo stesso prodotto Cardmarket: normale e reverse usano la stessa scheda prezzi.</li>
      <li>I prezzi sono di ieri o di oggi, non in tempo reale, e mescolano lingue e condizioni.</li></ul>
      <h2>${icon('bulb')}Come migliorarlo</h2><ul class="facts"><li>Scansiona e conferma le carte senza immagine: la tua foto diventa il riferimento e la volta dopo le riconosco dal disegno. <span id="taught"></span></li>
      <li>Per le carte di pregio imposta «Il tuo prezzo» dalla scheda.</li>
      <li>Segnala a TCGdex le immagini e i dati mancanti: la correzione arriva a tutti. <a class="back" href="https://github.com/tcgdex/cards-database/issues" target="_blank" rel="noopener">Apri una segnalazione</a></li></ul></section>
    <section class="pane"><h2>${icon('info')}Informazioni</h2><p class="mute">Catalogo di ${cat.cards.length.toLocaleString('it-IT')} carte da TCGdex. Il riconoscimento avviene sul telefono: le foto non vengono inviate. App personale non affiliata a Nintendo, The Pokémon Company o Cardmarket. Nomi, marchi e immagini delle carte sono dei rispettivi titolari.</p><p><a class="back" href="LICENZE-TERZE-PARTI.txt" target="_blank" rel="noopener">Licenze del software incluso</a></p></section><p class="version">Godpack ${VERSION} · ${DATE}<br><span id="fresh">${navigator.onLine ? 'Controllo aggiornamenti…' : 'Sei offline'}</span></p>`;
  checkUpdate();
  art.load().then(() => { const n = view.querySelector('#noimg'), t = view.querySelector('#taught'); if (n) n.textContent = plural(art.missing(), 'carta', 'carte'); if (t && art.taught()) t.textContent = `Ne ho già imparate ${art.taught()}.`; }).catch(() => { const n = view.querySelector('#noimg'); if (n) n.textContent = 'Alcune carte'; });
  view.querySelector('#restore').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
}

/* ---------- pannelli ---------- */
let sheetToken = 0;
let sheetKind = '', ctxScan = null; // ctxScan: foto in attesa di un nome
function openSheet(html, kind = '') { sheetToken++; sheetKind = kind; ctxScan = null; fixing = null; scan.pause(true); sheet.innerHTML = html; sheet.hidden = shade.hidden = false; sheet.scrollTop = 0; return sheetToken; }
function closeSheet() { sheetToken++; sheetKind = ''; ctxScan = null; fixing = null; if (tab === 'scan' && !many) { if (view.querySelector('video')) scan.pause(false); else scanView(); } sheet.hidden = shade.hidden = true; sheet.innerHTML = ''; }
const head = (t) => `<div class="shead"><h2>${t}</h2><button class="close" data-act="close" aria-label="Chiudi">${icon('close')}</button></div>`;
const mine = (id) => `<span class="thumb"><img data-photo="${esc(id)}" data-full="1" alt="La tua foto"></span>`;
// Da dove viene il riconoscimento: un punteggio complessivo e i singoli indizi.
function scoreHtml(clues, twins) {
  if (!clues) return '';
  const p = twins ? Math.min(0.5, trust.score(clues)) : trust.score(clues), bar = (v, t) => `<i class="meter"><b style="width:${Math.max(4, Math.round(Math.min(1, v) * 100))}%"></b></i><span>${t}</span>`;
  return `<details class="score"><summary><span>Affidabilità</span><strong class="${p >= trust.limit() ? 'up' : ''}">${percent(p)}</strong></summary><dl>
    <dt>Disegno</dt><dd>${clues.art == null ? '<span>nel catalogo manca l’immagine</span>' : bar(clues.art, `${Math.round(Math.max(0, clues.art) * 100)}%`)}</dd>
    <dt>Distacco dalla seconda</dt><dd>${clues.art == null ? '<span>–</span>' : bar(clues.gap / 0.4, clues.gap > 0.14 ? 'netto' : clues.gap > 0.05 ? 'medio' : 'minimo')}</dd>
    <dt>Numero letto</dt><dd><span>${clues.num >= 0.9 ? 'coincide' : clues.num > 0.3 ? 'in parte' : 'non usato o non leggibile'}</span></dd>
    <dt>Nome letto</dt><dd><span>${clues.name ? 'coincide' : 'non usato o non leggibile'}</span></dd></dl></details>`;
}
// photo: foto da confermare, mostrata accanto a quella del catalogo.
const top = (c, p, photo) => `${photo ? `<div class="cmp"><button data-act="zoom" data-id="${esc(photo)}">${mine(photo)}<small>La tua</small></button><div>${thumb(c, 'high')}<small>Catalogo</small></div></div>` : ''}<div class="top">${photo ? '' : `<div class="pic">${thumb(c, 'high')}</div>`}<div><h3>${esc(c.name)}</h3><p class="mute">${esc(c.set.name)}<br>${esc(cat.printed(c))} · ${esc(cat.RARITY[c.rarity] || c.rarity)}</p><p class="price" id="p">${p}</p><p id="pc"></p></div></div>`;
const variantField = (c, sel) => (c.variants.length > 1 ? `<div class="field"><span>Versione</span><div class="wrap">${c.variants.map((v) => `<button class="chip" data-v="${esc(v.key)}" aria-pressed="${v.key === sel}">${esc(cat.variantLabel(v.key))}</button>`).join('')}</div></div>` : `<div class="field"><span>Versione</span>${esc(cat.variantLabel(sel))}</div>`);
const opts = (o, s) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === s ? 'selected' : ''}>${o === COND ? `${k} · ${v}` : v}</option>`).join('');
const fields = (f) => `<div class="two"><div class="field"><label for="cond">Condizione</label><select id="cond">${opts(COND, f.cond)}</select></div><div class="field"><label for="lang">Lingua</label><select id="lang">${opts(LANG, f.lang)}</select></div></div>
  <div class="two"><div class="field"><span>Quantità</span><div class="step"><button data-step="-1" aria-label="Meno">−</button><output id="qty">${f.qty}</output><button data-step="1" aria-label="Più">+</button></div></div>
  <div class="field"><label for="buy">Pagata, cad. (€)</label><input id="buy" inputmode="decimal" placeholder="facoltativo" value="${f.buy != null ? String(f.buy).replace('.', ',') : ''}"></div></div>`;
const statsHtml = (q) => (q ? `<div class="stats">${[['Minimo', q.low], ['1 giorno', q.avg1], ['7 giorni', q.avg7], ['30 giorni', q.avg30]].map(([l, n]) => `<div><b>${n ? eur(n, true) : '–'}</b>${l}</div>`).join('')}</div>${q.shared ? '<p class="mute">Prezzo della versione base: questa versione non è distinta su Cardmarket.</p>' : ''}` : '');

function bindForm(f, onVariant) {
  sheet.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => { f.v = b.dataset.v; sheet.querySelectorAll('[data-v]').forEach((x) => x.setAttribute('aria-pressed', x === b)); onVariant(); }; });
  sheet.querySelectorAll('[data-step]').forEach((b) => { b.onclick = () => { f.qty = Math.max(1, Math.min(999, f.qty + Number(b.dataset.step))); sheet.querySelector('#qty').textContent = f.qty; }; });
}
function readForm(f) {
  f.cond = sheet.querySelector('#cond').value; f.lang = sheet.querySelector('#lang').value;
  const b = sheet.querySelector('#buy').value.trim(); f.buy = b ? num(b) : null;
  return f;
}
// Mostra subito il prezzo salvato e poi quello fresco, se il pannello è ancora aperto.
async function livePrice(card, getV, token) {
  const show = (wait) => {
    if (token !== sheetToken) return;
    const q = pr.quote(card, cat.variantOf(card, getV()));
    sheet.querySelector('#p').textContent = q ? eur(q.value) : wait ? '…' : 'n.d.';
    sheet.querySelector('#pc').innerHTML = q ? change(q).replace('</small>', ' su 30 giorni</small>') : wait ? '' : '<small class="mute">Prezzo non disponibile ora</small>';
    sheet.querySelector('#st').innerHTML = statsHtml(q);
  };
  const v = cat.variantOf(card, getV());
  const old = pr.stale(card, v) && navigator.onLine;
  show(old);
  if (old) { try { await pr.fetchCard(card); } catch (e) { /* resta l'ultimo prezzo salvato */ } show(false); }
  return () => show(false);
}
const DEF = { cond: localStorage.getItem('cond') || 'NM', lang: 'IT' };

function addSheet(card, { alts = [], scan: s = null } = {}) {
  const f = { v: card.variants[0].key, cond: DEF.cond, lang: DEF.lang, qty: 1, buy: null }, have = owned().get(card.id) || 0;
  const token = openSheet(`${head(s ? 'È questa?' : 'Carta')}${top(card, '…', s && s.id)}
    ${s && s.dup ? '<p class="mute" style="margin-bottom:10px">Somiglia molto all’ultima fotografata: aggiungila solo se è una seconda copia.</p>' : ''}
    ${card.twins ? `<div class="twin"><b>Originale o ristampa?</b><p>La ristampa porta il numero dell'originale, ma il valore cambia molto. Se sulla tua carta c'è il logo ${[...new Set((card.reprint ? [card] : card.twins).map((c) => (/30/.test(c.set.name) ? 'dei 30 anni' : 'dei 25 anni')))].join(' o ')}, è la ristampa.</p><div class="wrap">${[card, ...card.twins].sort((a, b) => (a.set.date < b.set.date ? -1 : 1)).map((c) => `<button class="chip" data-twin="${esc(c.id)}" aria-pressed="${c === card}">${esc(c.set.name)} · ${c.set.date.slice(0, 4)}</button>`).join('')}</div></div>` : ''}
    ${alts.length ? `<p class="mute" style="margin-bottom:6px">Non è lei? Scegli tra le simili</p><div class="alts">${alts.map((c) => cell(c, 1, `${esc(c.set.code || c.set.id)} ${esc(cat.printed(c))}`, 'alt')).join('')}</div>` : ''}
    ${s && s.clues && s.cand && s.cand[0] === card.id ? scoreHtml(s.clues, card.twins) : ''}${variantField(card, f.v)}${fields(f)}<div id="st"></div>${have ? `<p class="mute">Ne hai già ${have}.</p>` : ''}
    <div class="stack"><button class="btn" id="add">${icon('plus')}Aggiungi alla collezione</button>
    ${have || s ? '' : `<button class="btn alt" id="wish">${icon('heart')}${wish.has(card.id) ? 'Togli dai desideri' : 'Aggiungi ai desideri'}</button>`}
    <button class="btn alt" data-act="search">${icon('find')}Cerca un'altra carta</button><a class="btn alt" id="cm" target="_blank" rel="noopener">${icon('shop')}Vedi le offerte su Cardmarket</a>${s && s.id ? `<button class="btn warn" data-act="discard" data-id="${esc(s.id)}">${icon('trash')}Elimina la foto</button>` : ''}</div>`);
  ctxScan = s;
  let repaint = () => {};
  const link = () => { sheet.querySelector('#cm').href = cat.cardmarketUrl(card, cat.variantOf(card, f.v), sheet.querySelector('#lang').value); };
  bindForm(f, () => { link(); repaint(); });
  sheet.querySelector('#lang').onchange = link;
  link();
  repaint = () => livePrice(card, () => f.v, token);
  repaint();
  sheet.querySelectorAll('[data-act=alt]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); addSheet(cat.byId.get(b.dataset.id), { alts: [card, ...alts].filter((c) => c.id !== b.dataset.id), scan: s }); }; });
  sheet.querySelectorAll('[data-twin]').forEach((b) => { b.onclick = () => addSheet(cat.byId.get(b.dataset.twin), { alts, scan: s }); });
  sheet.querySelector('#add').onclick = async (e) => {
    e.target.disabled = true;
    readForm(f);
    localStorage.setItem('cond', DEF.cond = f.cond); DEF.lang = f.lang;
    if (s && s.id) f.photo = s.id;
    if (s) { f.seen = true; if (s.clues && s.cand[0] === card.id) f.clues = s.clues; }
    try {
      const it = await addItem(card, f);
      if (s) recent.unshift(it.id);
      const first = s && s.cand && cat.byId.get(s.cand[0]);
      if (first && s.clues && !card.twins && !first.twins) trust.learn(s.id || uid(), s.clues, first === card);
      if (s && s.id) { learnPhoto(card.id, s.id); await inbox.take(s.id); }
      if (s && s.make) { sound.play('add'); await keepPhoto(it.id, await s.make(card), false); }
    } catch (err) { e.target.disabled = false; return toast('Salvataggio non riuscito: memoria piena?'); }
    if (s && s.id) nextScan(); else closeSheet();
    toast(`${card.name} aggiunta`);
    if (tab !== 'scan') render(true);
  };
  const w = sheet.querySelector('#wish');
  if (w) w.onclick = async () => {
    if (wish.has(card.id)) { wish.delete(card.id); await store.del('wish', card.id); } else { const o = { cid: card.id }; wish.set(card.id, o); await store.put('wish', o); }
    closeSheet(); toast(wish.has(card.id) ? 'Aggiunta ai desideri' : 'Tolta dai desideri'); if (tab !== 'scan') render(true);
  };
}

function itemSheet(id) {
  const r = info(items.get(id));
  const f = { ...r.it, v: r.v.key };
  const token = openSheet(`${head('In collezione')}${top(r.card, '…')}${r.it.photo ? `<div class="seg" role="group" aria-label="Immagine"><button data-act="cata" data-id="${esc(id)}" aria-pressed="true">${icon('book')}Catalogo</button><button data-act="mine" data-id="${esc(id)}" aria-pressed="false">${icon('camera')}La mia carta</button></div>` : ''}${r.it.seen === false ? `<div class="twin"><b>È davvero lei?</b><p>L’ho aggiunta da sola. La tua risposta mi insegna quanto fidarmi.</p><div class="wrap"><button class="chip" data-act="right" data-id="${esc(id)}">${icon('check')}Sì, è lei</button><button class="chip" data-act="fix" data-id="${esc(id)}">${icon('edit')}No, correggi</button></div></div>` : ''}${scoreHtml(r.it.clues, r.card.twins)}<div id="st"></div><section class="chart" id="chart"></section>
    ${f.chk ? '<p class="check">Controlla la versione: normale e reverse hanno lo stesso numero ma prezzi diversi.</p>' : ''}
    ${variantField(r.card, f.v)}${fields(f)}<div class="two"><div class="field"><label for="manual">Il tuo prezzo (€)</label><input id="manual" inputmode="decimal" placeholder="usa Cardmarket" value="${f.manual != null ? String(f.manual).replace('.', ',') : ''}"></div>
    <div class="field"><label for="note">Nota</label><input id="note" maxlength="200" placeholder="es. scatola 2" value="${esc(f.note || '')}"></div></div>
    <div class="stack"><button class="btn" id="save">${icon('check')}Salva</button><button class="btn alt" data-act="shoot" data-id="${esc(id)}">${icon('camera')}${r.it.photo ? 'Rifai la foto' : 'Aggiungi la tua foto'}</button><a class="btn alt" id="cm" target="_blank" rel="noopener">${icon('shop')}Vedi le offerte su Cardmarket</a><button class="btn warn" id="del">${icon('trash')}Rimuovi dalla collezione</button></div>`);
  const paint = async () => {
    sheet.querySelector('#cm').href = cat.cardmarketUrl(r.card, cat.variantOf(r.card, f.v), sheet.querySelector('#lang').value);
    const draw = () => { if (token !== sheetToken) return; const q = pr.quote(r.card, cat.variantOf(r.card, f.v)); lineChart(sheet.querySelector('#chart'), q ? q.hist : [], eur, `Prezzo di ${r.card.name}`); };
    draw(); await livePrice(r.card, () => f.v, token); draw();
  };
  bindForm(f, paint);
  sheet.querySelector('#lang').onchange = paint;
  paint();
  sheet.querySelector('#save').onclick = async () => {
    readForm(f);
    const m = sheet.querySelector('#manual').value.trim();
    f.chk = false; f.manual = m ? num(m) : null; f.note = sheet.querySelector('#note').value.trim();
    await store.put('items', f); items.set(id, f); await snapshot(); closeSheet(); render(true); toast('Salvata');
  };
  const d = sheet.querySelector('#del');
  d.onclick = async () => {
    if (!d.dataset.sure) { d.dataset.sure = 1; d.textContent = 'Tocca ancora per confermare'; return; }
    await store.del('items', id); items.delete(id); await photos.remove(r.it.photo); await snapshot(); closeSheet(); render(true); toast(`${r.card.name} rimossa`);
  };
}

async function rightItem(id) {
  const it = { ...items.get(id), seen: true };
  delete it.cand;
  items.set(id, it); await store.put('items', it);
  trust.learn(id, it.clues, true);
  learnPhoto(it.cid, it.photo);
  itemSheet(id); toast('Grazie, confermata');
}
// Correzione: propone le altre possibili, oppure la ricerca.
let fixing = null;
function fixSheet(id) {
  const it = items.get(id), alts = (it.cand || []).slice(1).map((c) => cat.byId.get(c)).filter(Boolean);
  if (!alts.length) { searchSheet(); fixing = id; return; }
  openSheet(`${head('Quale carta è?')}<div class="alts">${alts.map((c) => cell(c, 1, `${esc(c.set.code || c.set.id)} ${esc(cat.printed(c))}`, 'card')).join('')}</div><div class="stack"><button class="btn alt" data-act="search">Cercala per nome</button></div>`);
  fixing = id;
}
async function fixItem(id, card) {
  const old = items.get(id), wrong = cat.byId.get(old.cid);
  if (card.id !== old.cid) { trust.learn(id, old.clues, false); art.unteach(wrong); } else trust.learn(id, old.clues, true);
  const it = { ...old, cid: card.id, v: card.variants[0].key, seen: true, chk: card.variants.length > 1, manual: null };
  delete it.cand;
  if (card.id !== old.cid) delete it.clues;
  items.set(id, it); await store.put('items', it);
  learnPhoto(card.id, it.photo);
  await snapshot();
  if (tab !== 'scan') render(true); else tray();
  itemSheet(id); toast(`Corretta: ${card.name}`); updatePrices();
}

// Nella scheda: passa dalla foto del catalogo alla tua. Un tocco sulla tua la ingrandisce.
function showMine(id, on = true) {
  const r = info(items.get(id)), pic = sheet.querySelector('.pic');
  if (!pic || (on && !r.it.photo)) return;
  pic.innerHTML = on ? `<button data-act="zoom" data-id="${esc(r.it.photo)}" aria-label="Ingrandisci la tua foto">${mine(r.it.photo)}</button>` : thumb(r.card, 'high');
  sheet.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.act === 'mine') === on));
}

function searchSheet() {
  const s = ctxScan, fix = fixing;
  openSheet(`${head('Cerca una carta')}<label class="seek">${icon('find')}<input class="search" id="sq" type="search" placeholder="Nome e numero, es. Charizard 6/165" aria-label="Cerca una carta" autocomplete="off"></label><div id="sr" class="list" style="margin:12px -16px 0;min-height:50vh"><div class="empty"><p>Scrivi almeno due lettere o il numero stampato.</p></div></div>`);
  ctxScan = s; fixing = fix;
  const q = sheet.querySelector('#sq'), out = sheet.querySelector('#sr');
  let t;
  q.oninput = () => { clearTimeout(t); t = setTimeout(() => {
    const nm = /(\w+)\s*\/\s*(\w+)/.exec(q.value), key = nm && nm[1].replace(/^0+/, '').toUpperCase(), tot = nm && parseInt(nm[2].replace(/\D/g, ''), 10);
    const words = q.value.replace(/\w+\s*\/\s*\w*/, ' ').split(/\s+/).map(norm).filter(Boolean);
    if (!nm && words.join('').length < 2) { out.innerHTML = '<div class="empty"><p>Scrivi almeno due lettere o il numero stampato.</p></div>'; return; }
    const hit = cat.cards.filter((c) => (!nm || (c.key === key && (!tot || c.set.total === tot))) && words.every((w) => norm(c.name).includes(w) || norm(c.set.name).includes(w) || c.key.toLowerCase() === w || c.set.code.toLowerCase() === w)).slice(0, 60);
    out.innerHTML = hit.length ? hit.map((c) => `<button class="item" data-act="card" data-id="${esc(c.id)}">${thumb(c)}<span class="mid"><b>${esc(c.name)}</b><small>${esc(c.set.name)} · ${esc(cat.printed(c))}</small></span></button>`).join('') : '<div class="empty"><p>Nessuna carta trovata.</p></div>';
  }, 180); };
  q.focus();
}

/* ---------- file ---------- */
async function saveFile(name, type, ...parts) {
  const file = new File(parts, name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/* Copia con foto: "GODPACK2", lunghezza dell'intestazione (4 byte), intestazione JSON, poi le foto una dopo l'altra. */
const MAGIC = 'GODPACK2';
let packed = null; // iOS apre il foglio di condivisione solo subito dopo un tocco: prima si prepara, poi si salva
async function backup(withPhotos) {
  const d = { app: 'godpack', version: 2, items: [...items.values()], wish: [...wish.values()], prices: [...pr.prices.values()], days, trust: trust.dump(), refs: art.refsOut() };
  if (!withPhotos) return saveFile(`godpack-${today()}.json`, 'application/json', JSON.stringify(d));
  openSheet(`${head('Copia con le foto')}<p class="mute" id="bk">Preparo la copia…</p><div class="stack"><button class="btn" id="bks" disabled>Salva il file</button></div>`);
  const token = sheetToken, parts = [];
  d.scans = [...inbox.scans.values()];
  d.photos = [];
  try {
    const ids = await store.keys('photos');
    for (const id of ids) {
      if (token !== sheetToken) return;
      const p = await store.get('photos', id);
      if (!p) continue;
      parts.push(new Blob([p.full, p.thumb]));
      d.photos.push({ id, full: p.full.byteLength, thumb: p.thumb.byteLength });
      sheet.querySelector('#bk').textContent = `Preparo la copia: ${parts.length} foto di ${ids.length}`;
    }
  } catch (e) { return toast('Copia non riuscita'); }
  if (token !== sheetToken) return;
  const headBytes = new TextEncoder().encode(JSON.stringify(d)), len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, headBytes.length, true);
  packed = [MAGIC, len, headBytes, ...parts];
  sheet.querySelector('#bk').textContent = `${plural(d.items.length, 'voce', 'voci')} e ${plural(d.photos.length, 'foto', 'foto')}, ${(packed.reduce((n, p) => n + (p.size || p.length), 0) / 1e6).toFixed(1).replace('.', ',')} MB. Pronta.`;
  const b = sheet.querySelector('#bks');
  b.disabled = false;
  b.onclick = async () => { await saveFile(`godpack-${today()}-foto.godpack`, 'application/octet-stream', ...packed); packed = null; closeSheet(); };
}
function csv() {
  const q = (s) => { const t = String(s == null ? '' : s); return `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; }, n = (x) => (x ? x.toFixed(2).replace('.', ',') : '');
  const lines = [['Nome', 'Set', 'Sigla', 'Numero', 'Rarità', 'Versione', 'Condizione', 'Lingua', 'Quantità', 'Prezzo', 'Totale', 'Pagata', 'Media 30 gg', 'Aggiunta', 'Nota']];
  for (const r of rows()) lines.push([r.card.name, r.card.set.name, r.card.set.code, r.card.num, cat.RARITY[r.card.rarity] || r.card.rarity, cat.variantLabel(r.v.key), r.it.cond, r.it.lang, r.it.qty, n(r.price), n(r.price * r.it.qty), n(r.it.buy), n(r.q && r.q.avg30), r.it.added.slice(0, 10), r.it.note]);
  return saveFile(`collezione-${today()}.csv`, 'text/csv', `\ufeff${lines.map((l) => l.map(q).join(';')).join('\r\n')}`);
}
async function restore(file) {
  let d, body = 0;
  try {
    if (await file.slice(0, 8).text() === MAGIC) {
      const n = new DataView(await file.slice(8, 12).arrayBuffer()).getUint32(0, true);
      d = JSON.parse(await file.slice(12, 12 + n).text());
      body = 12 + n;
      if (file.size !== body + d.photos.reduce((s, p) => s + p.full + p.thumb, 0) || !d.photos.every((p) => typeof p.id === 'string' && p.full > 0 && p.thumb > 0)) throw new Error();
    } else d = JSON.parse(await file.text());
    if (d.app !== 'godpack' || !Array.isArray(d.items) || !d.items.every((i) => typeof i.id === 'string' && typeof i.cid === 'string' && typeof i.v === 'string' && typeof i.added === 'string' && COND[i.cond] && LANG[i.lang] && i.qty > 0)) throw new Error();
    for (const p of d.prices || []) if (typeof p.cm !== 'number' || !p.last || !Array.isArray(p.hist)) throw new Error();
    for (const s of d.scans || []) if (typeof s.id !== 'string' || !Array.isArray(s.cand)) throw new Error();
  } catch (e) { return toast('Questo file non è una copia valida'); }
  const go = async () => {
    toast('Ripristino in corso…');
    try {
      let at = body;
      for (const p of d.photos || []) {
        await store.put('photos', { id: p.id, full: await file.slice(at, at + p.full).arrayBuffer(), thumb: await file.slice(at + p.full, at + p.full + p.thumb).arrayBuffer() });
        at += p.full + p.thumb;
      }
      await store.replaceAll(d);
      if (d.trust) trust.restore(d.trust);
      if (d.refs && typeof d.refs === 'object') art.refsIn(d.refs);
      toast(`${plural(d.items.length, 'voce ripristinata', 'voci ripristinate')}`);
    } catch (e) { toast('Ripristino non riuscito, collezione invariata'); }
    await loadData(); await tidyPhotos(); closeSheet(); render(); updatePrices(); inbox.run().catch(() => {});
  };
  if (!items.size && !inbox.scans.size) return go();
  const lost = [...items.values()].filter((i) => i.photo).length && !(d.photos || []).length && !d.items.some((i) => i.photo);
  openSheet(`${head('Sostituire la collezione?')}<p>Le ${items.size} voci attuali verranno sostituite dalle ${d.items.length} della copia.${lost ? ' <b>La copia non contiene foto: quelle attuali andranno perse.</b>' : ''}</p><div class="stack"><button class="btn" id="yes">Sostituisci</button><button class="btn alt" data-act="close">Annulla</button></div>`);
  sheet.querySelector('#yes').onclick = (e) => { e.target.disabled = true; go(); };
}
// Elimina le foto che nessuna carta usa più e toglie i riferimenti a foto assenti.
async function tidyPhotos() {
  const used = new Set([...items.values()].map((i) => i.photo).filter(Boolean).concat([...inbox.scans.keys()])), have = new Set(await store.keys('photos'));
  for (const id of have) if (!used.has(id)) await photos.remove(id);
  for (const i of items.values()) if (i.photo && !have.has(i.photo)) { i.photo = ''; await store.put('items', i); }
}
function zoom(id) {
  const z = document.createElement('button');
  z.className = 'zoom'; z.dataset.act = 'unzoom'; z.setAttribute('aria-label', 'Chiudi la foto');
  z.innerHTML = `<img data-photo="${esc(id)}" data-full="1" alt="La tua carta">`;
  document.body.append(z);
}

/* ---------- scorri a sinistra per rimuovere ---------- */
async function removeItem(id) {
  const s = inbox.scans.get(id);
  if (s) { await inbox.hide(id); sound.play('undo'); toast('Foto eliminata', () => inbox.back(s), () => { photos.remove(id).catch(() => {}); }); return; }
  const it = items.get(id), card = it && cat.byId.get(it.cid);
  if (!it) return;
  items.delete(id);
  await store.del('items', id);
  await snapshot();
  const again = () => { if (sheetKind === 'inbox') inboxSheet(true); if (tab === 'scan') tray(); else render(true); };
  again();
  sound.play('undo');
  toast(`${card.name}${it.qty > 1 ? ` ×${it.qty}` : ''} rimossa`, async () => { items.set(id, it); await store.put('items', it); await snapshot(); again(); }, () => { photos.remove(it.photo).catch(() => {}); });
}
const OPEN = 92; // larghezza del pulsante rosso
let sw = null, opened = null;
const slide = (box, x, ease) => { const b = box.querySelector('.item'); b.style.transition = ease ? 'transform .2s ease-out' : 'none'; b.style.transform = x ? `translateX(${x}px)` : ''; box.classList.toggle('wide', x < -box.offsetWidth * 0.55); };
function shut() { if (opened && opened.isConnected) slide(opened, 0, true); opened = null; }
document.addEventListener('pointerdown', (e) => {
  const box = e.target.closest('.swipe');
  if (opened && opened !== box) shut();
  sw = box && !e.target.closest('.rm') ? { box, x: e.clientX, y: e.clientY, from: opened === box ? -OPEN : 0, on: false } : null;
});
document.addEventListener('pointermove', (e) => {
  if (!sw) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (!sw.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } // sta scorrendo l'elenco
    if (Math.abs(dx) < 10) return;
    sw.on = true;
    sw.box.querySelector('.item').setPointerCapture(e.pointerId);
  }
  sw.at = Math.min(0, sw.from + dx);
  slide(sw.box, sw.at, false);
});
const drop = (e) => {
  if (!sw || !sw.on) { if (sw && sw.from && e.type === 'pointerup') { shut(); skip = true; } sw = null; return; }
  const { box, at } = sw;
  sw = null; skip = true;
  setTimeout(() => { skip = false; }, 350);
  if (e.type === 'pointerup' && at < -box.offsetWidth * 0.55) { slide(box, -box.offsetWidth, true); opened = null; setTimeout(() => removeItem(box.dataset.id), 180); } else if (at < -OPEN / 2) { slide(box, -OPEN, true); opened = box; } else { slide(box, 0, true); opened = null; }
};
let skip = false; // il tocco che chiude o trascina una riga non deve aprire la scheda
document.addEventListener('pointerup', drop);
document.addEventListener('pointercancel', drop);
document.addEventListener('click', (e) => { if (skip && e.target.closest('.swipe')) { skip = false; if (!e.target.closest('.rm')) { e.stopPropagation(); e.preventDefault(); } } }, true);

/* ---------- avvio ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab],[data-act]');
  if (!b || b.disabled) return;
  if (b.dataset.tab === 'scan') sound.wake();
  if (b.dataset.tab) { if (tab === b.dataset.tab && tab === 'scan') return; tab = b.dataset.tab; attach = null; many = false; openSet = null; limit = 80; render(); return; }
  const id = b.dataset.id;
  ({
    itis: () => confirmScan(id), right: () => rightItem(id), fix: () => fixSheet(id), undopage: undoPage, forget: () => { trust.forget(); render(true); toast('Apprendimento azzerato'); },
    reload, close: closeSheet, search: searchSheet, item: () => itemSheet(id), card: () => {
      if (fixing) return fixItem(fixing, cat.byId.get(id));
      // Dalla ricerca mentre scansioni: la carta scelta resta pronta da aggiungere con la sua foto.
      if (tab === 'scan' && !ctxScan && view.querySelector('video')?.srcObject) { closeSheet(); scan.choose(cat.byId.get(id)); } else addSheet(cat.byId.get(id), { scan: ctxScan });
    },
    pick: () => scan.choose(cat.byId.get(id)), wrong: searchSheet, undo: undoAdd, vers: () => { pick.v = id; panel(view.querySelector('.cam').dataset.phase, pick.card, []); },
    remove: () => { opened = null; removeItem(id); }, mine: () => showMine(id), cata: () => showMine(id, false),
    inbox: inboxSheet, scan: () => scanSheet(id), discard: async () => { await inbox.discard(id); nextScan(); toast('Foto eliminata'); },
    shoot: () => { sound.wake(); attach = id; closeSheet(); tab = 'scan'; render(); }, zoom: () => zoom(id), unzoom: () => b.remove(),
    grid: () => { ui.grid = !ui.grid; localStorage.setItem('grid', ui.grid ? '1' : '0'); render(true); },
    filter: () => { ui.filter = id; limit = 80; render(true); }, morerows: () => { limit += 80; render(true); },
    set: () => { openSet = cat.sets.find((s) => s.id === id); ui.missing = 'all'; render(); }, sets: () => { openSet = null; render(); },
    missing: () => { ui.missing = id; render(true); }, refresh: () => updatePrices(true), backup: () => backup(true), backupdata: () => backup(false), csv,
  }[b.dataset.act] || (() => {}))();
});
shade.onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
addEventListener('resize', () => { scan.layout(); multi.layout(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (tab === 'scan' && !many) scan.stop(); } else { if (tab === 'scan' && !many) { scanView(); if (!sheet.hidden) scan.pause(true); } updatePrices(); inbox.run().catch(() => {}); }
});
/* ---------- aggiornamenti dell'app ---------- */
let updated = false; // una versione nuova è già scaricata: basta ricaricare
const reload = () => location.reload();
async function watchUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const before = navigator.serviceWorker.controller; // alla prima apertura non c'è nulla da sostituire
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!before || updated) return;
    updated = true;
    if (tab === 'more') render(true); else toast('Nuova versione pronta', reload, null, 'Aggiorna');
  });
  try { await navigator.serviceWorker.register('sw.js'); } catch (e) { /* offline: resta la versione salvata */ }
}
async function checkUpdate() {
  const set = (t, act) => { const e = view.querySelector('#fresh'); if (e) e.innerHTML = act ? `<button class="back" data-act="reload">${t}</button>` : t; };
  if (updated) return set('Nuova versione pronta: tocca per aggiornare', true);
  if (!navigator.onLine || !('serviceWorker' in navigator)) return set(navigator.onLine ? '' : 'Sei offline');
  try {
    const r = await navigator.serviceWorker.getRegistration();
    if (r) await r.update();
    set(updated ? 'Nuova versione pronta: tocca per aggiornare' : r && (r.installing || r.waiting) ? 'Scarico la nuova versione…' : 'È la versione più recente', updated);
  } catch (e) { set(''); }
}
async function loadData() {
  items.clear(); wish.clear(); pr.prices.clear();
  for (const i of await store.all('items')) items.set(i.id, i);
  for (const w of await store.all('wish')) wish.set(w.cid, w);
  days = await store.all('days');
  await pr.load();
  await inbox.load();
}
(async () => {
  try {
    await Promise.all([cat.load(), store.open()]);
    await loadData();
    inbox.listen(inboxChanged);
    tidyPhotos().catch(() => {});
    render();
    updatePrices();
    inbox.run().catch(() => {});
  } catch (e) {
    view.innerHTML = '<p class="loading">Non riesco ad aprire il raccoglitore. Controlla la connessione, esci dalla navigazione privata e riapri.</p>';
  }
  watchUpdates();
})();
