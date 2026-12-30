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
import * as sync from './sync.js';
import * as pile from './pile.js';
import * as cl from './classi.js';
import * as dati from './dati.js';
import * as scheda from './scheda.js';
import * as media from './media.js';
import { parseRepo, newRepoUrl, newTokenUrl } from './github.js';
import { icon } from './icons.js';
import { VERSION, DATE, newest } from './version.js';
import { small } from './vision.js';
import { lineChart } from './chart.js';
import { norm } from './match.js';

const PC = true; // dal computer lo stesso indirizzo apre il sito di consultazione
const view = document.getElementById('view'), sheet = document.getElementById('sheet'), shade = document.getElementById('shade');
const items = new Map(), wish = new Map();
let days = [], tab = 'home', openSet = null, busy = '', limit = 80;
const ui = { q: '', sort: 'added', filter: 'all', grid: localStorage.getItem('grid') === '1', setQ: '', missing: 'all', kind: '', sets: 'sets' };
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
// La foto più recente che hai di ogni carta: è la sua icona quando le immagini ufficiali sono spente.
let shots = null;
function shotOf(c) {
  if (!shots) { shots = new Map(); for (const i of [...items.values()].sort((a, b) => (a.added < b.added ? -1 : 1))) if (i.photo) shots.set(i.cid, i.photo); queueMicrotask(() => { shots = null; }); }
  return shots.get(c.id);
}
// Senza immagine: nome, numero ed espansione, che si vedono se il riquadro è abbastanza grande.
const face = (c, extra = '', shot = '', full = '', mark = false) => `<span class="thumb face" ${mark ? `data-face="${esc(c.id)}"` : ''}>${extra}<b>${esc(c.name)}</b>${esc(c.num)}<small>${esc(c.set.name)}</small>${shot ? `<img alt="" data-photo="${esc(shot)}" ${full ? 'data-full="1"' : ''}>` : ''}</span>`;
// L'icona è quella del catalogo, se l'hai attivata; la tua foto si apre dalla scheda.
const thumb = (c, q = 'low', extra = '') => (media.on() ? `<span class="thumb">${extra}${esc(c.num)}<img loading="lazy" crossorigin="anonymous" alt="" data-en="${c.it ? cat.image(c, q, 'en') : ''}" src="${cat.image(c, q)}"></span>` : face(c, extra, shotOf(c), q === 'high', true));
const official = (c) => (media.on() ? thumb(c, 'high') : face(c)); // accanto alla tua foto, per il confronto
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
  if (sheetKind === 'inbox') inboxSheet(true);
  if (r.failed) toast(`${plural(r.failed, 'carta non aggiornata', 'carte non aggiornate')}, riprovo alla prossima apertura`);
  else if (force) toast('Prezzi aggiornati');
}
const lastDate = () => rows().reduce((m, r) => (r.q && r.q.d > m ? r.q.d : m), '');
// Cardmarket consente di usare la sua guida prezzi se chi guarda sa che i prezzi sono suoi: ogni schermata con prezzi lo dice.
const cmDay = (d) => `Prezzi Cardmarket del ${new Date(`${d}T12:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`;
const statusText = () => { const d = lastDate(); return busy || (d ? cmDay(d) : ''); };
function status() { const s = view.querySelector('#status'); if (s) s.textContent = statusText(); }

/* ---------- viste ---------- */
function render(keep) {
  const y = view.scrollTop;
  if (tab !== 'scan') { scan.stop(); multi.stop(); }
  badge();
  document.querySelectorAll('#tabs button').forEach((b) => (b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  ({ home, sets: openSet ? oneSet : setList, scan: scanView, value, more })[tab]();
  view.scrollTop = keep ? y : 0;
}

function hero(t) {
  const diff = t.now - t.before, p = t.before ? (diff / t.before) * 100 : 0;
  return `<header class="hero"><button class="ver" data-act="check" aria-label="Versione ${VERSION}: controlla aggiornamenti">v${VERSION}${icon('refresh')}</button><h1>Valore della collezione</h1><p class="big">${eur(t.value)}</p>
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
  if (ui.kind) rs = rs.filter((r) => cl.has(r.card, ui.kind));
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
const itemRow = (r) => `<div class="swipe" data-id="${esc(r.it.id)}"><button class="rm" data-act="remove" data-id="${esc(r.it.id)}" tabindex="-1" aria-hidden="true">${icon('trash')}Rimuovi</button><button class="item" data-act="item" data-id="${esc(r.it.id)}">${thumb(r.card)}<span class="mid"><b>${esc(r.card.name)}${fresh.has(r.it.id) ? ' <i class="new">Nuova</i>' : ''}</b>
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
// Le classi di cui hai almeno una carta.
function kindPick() {
  const mine = [...owned().keys()].map((id) => cat.byId.get(id)).filter(Boolean), n = new Map();
  for (const c of mine) for (const k of cl.of(c)) n.set(k, (n.get(k) || 0) + 1);
  if (ui.kind && !n.has(ui.kind)) ui.kind = '';
  return n.size ? `<select id="kind" aria-label="Classe"><option value="">Ogni classe</option>${cl.KEYS.filter((k) => n.has(k)).map((k) => `<option value="${k}" ${ui.kind === k ? 'selected' : ''}>${esc(cl.INFO[k].name)} (${n.get(k)})</option>`).join('')}</select>` : '';
}
function home() {
  if (!items.size && !wish.size) {
    view.innerHTML = `${hero(totals([]))}<div id="todo">${todoHtml()}</div><div class="empty">${icon('book')}<h2>Il raccoglitore è vuoto</h2><p>Inquadra la prima carta: la riconosco tra ${cat.cards.length.toLocaleString('it-IT')} carte.</p><button class="btn" data-tab="scan">${icon('camera')}Scansiona una carta</button><button class="btn alt" data-act="search">${icon('find')}Cerca per nome</button></div>`;
    return;
  }
  view.innerHTML = `${hero(totals(rows()))}<div id="todo">${todoHtml()}</div><div class="tools"><div class="row"><label class="seek">${icon('find')}<input class="search" id="q" type="search" placeholder="Cerca nella collezione" aria-label="Cerca nella collezione" value="${esc(ui.q)}" autocomplete="off"></label>
    <button class="sq" data-act="grid" aria-label="${ui.grid ? 'Mostra come elenco' : 'Mostra come griglia'}">${icon(ui.grid ? 'list' : 'all')}</button></div>
    <div class="chips">${Object.entries(FILTERS).map(([k, v]) => `<button class="chip" data-act="filter" data-id="${k}" aria-pressed="${ui.filter === k}">${icon(FICON[k])}${v}</button>`).join('')}</div>
    ${ui.filter === 'wish' ? '' : `<div class="row sorter">${icon('sort')}<select id="sort" aria-label="Ordina">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select>${kindPick()}</div>`}</div>
    <div id="rows">${listHtml()}</div>`;
  view.querySelector('#q').oninput = (e) => { ui.q = e.target.value; limit = 80; view.querySelector('#rows').innerHTML = listHtml(); };
  const s = view.querySelector('#sort');
  if (s) s.onchange = () => { ui.sort = s.value; view.querySelector('#rows').innerHTML = listHtml(); };
  const k = view.querySelector('#kind');
  if (k) k.onchange = () => { ui.kind = k.value; limit = 80; view.querySelector('#rows').innerHTML = listHtml(); };
}

function owned() { const m = new Map(); for (const i of items.values()) m.set(i.cid, (m.get(i.cid) || 0) + i.qty); return m; }
const setTabs = () => `<div class="seg" style="margin:0 16px 4px" role="group" aria-label="Raggruppa per">${[['sets', 'Espansioni'], ['kinds', 'Classi']].map(([k, t]) => `<button data-act="setsby" data-id="${k}" aria-pressed="${ui.sets === k}">${t}</button>`).join('')}</div>`;
const kindSet = (k) => ({ kind: k, name: cl.INFO[k].name, cards: cl.cards(k) });
function kindList() {
  const own = owned();
  view.innerHTML = `<div class="title"><h1>Set</h1></div>${setTabs()}${cl.ready() ? cl.GROUPS.map(([g, o]) => `<h2 class="group">${esc(g)}</h2><div class="list">${Object.keys(o).map((k) => { const l = cl.cards(k), n = l.filter((c) => own.has(c.id)).length; return `<button class="item" data-act="kind" data-id="${k}"><span class="mid"><b>${esc(o[k][0])}</b><small class="two-l">${esc(o[k][1])}</small>${n ? `<div class="bar"><i style="width:${(n / l.length) * 100}%"></i></div>` : ''}</span><span class="end">${n}<span class="mute"> / ${l.length.toLocaleString('it-IT')}</span></span></button>`; }).join('')}</div>`).join('') : '<div class="empty"><p>Leggo le classi…</p></div>'}`;
}
function setList() {
  if (ui.sets === 'kinds') return kindList();
  const own = owned(), count = new Map();
  for (const id of own.keys()) { const c = cat.byId.get(id); if (c) count.set(c.set, (count.get(c.set) || 0) + 1); }
  const html = () => {
    const q = norm(ui.setQ);
    const list = cat.sets.filter((s) => !q || norm(`${s.name} ${s.code} ${s.serieName}`).includes(q)).sort((a, b) => (count.has(b) ? 1 : 0) - (count.has(a) ? 1 : 0));
    return list.length ? list.map((s) => { const n = count.get(s) || 0; return `<button class="item" data-act="set" data-id="${esc(s.id)}"><span class="mid"><b>${esc(s.name)}</b><small>${esc(s.serieName)} · ${s.date.slice(0, 4)}${s.code ? ` · ${esc(s.code)}` : ''}</small>${n ? `<div class="bar"><i style="width:${(n / s.cards.length) * 100}%"></i></div>` : ''}</span><span class="end">${n}<span class="mute"> / ${s.cards.length}</span></span></button>`; }).join('') : '<div class="empty"><p>Nessun set trovato.</p></div>';
  };
  view.innerHTML = `<div class="title"><h1>Set</h1></div>${setTabs()}<div class="tools"><label class="seek">${icon('find')}<input class="search" type="search" placeholder="Nome o sigla del set" aria-label="Cerca un set" value="${esc(ui.setQ)}" autocomplete="off"></label></div><div class="list">${html()}</div>`;
  view.querySelector('input').oninput = (e) => { ui.setQ = e.target.value; view.querySelector('.list').innerHTML = html(); };
}
function oneSet() {
  const s = openSet, own = owned(), n = s.cards.filter((c) => own.has(c.id)).length, tot = s.cards.length.toLocaleString('it-IT');
  const list = s.cards.filter((c) => ui.missing === 'all' || (ui.missing === 'own') === own.has(c.id)), cut = s.kind ? list.slice(0, Math.ceil(limit / 3) * 3) : list;
  view.innerHTML = `<div class="title" style="padding-bottom:0"><button class="back" data-act="sets">‹ ${s.kind ? 'Classi' : 'Set'}</button></div>
    <div style="padding:0 16px"><h1 style="font-size:24px">${esc(s.name)}</h1><p class="mute">${n} di ${tot} carte · ${n && n / s.cards.length < 0.01 ? 'meno dell’1' : Math.floor((n / s.cards.length) * 100)}%</p><div class="bar"><i style="width:${(n / s.cards.length) * 100}%"></i></div>${s.kind ? `<p style="margin-top:10px;font-size:15px">${esc(cl.INFO[s.kind].text)}</p>` : ''}</div>
    <div class="chips" style="margin:12px 0 0">${[['all', 'Tutte'], ['miss', 'Mancanti'], ['own', 'Possedute']].map(([k, l]) => `<button class="chip" data-act="missing" data-id="${k}" aria-pressed="${ui.missing === k}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="grid">${cut.map((c) => cell(c, own.get(c.id) || 0, `${s.kind ? `${esc(c.set.code || c.set.name)} ` : ''}${esc(cat.printed(c))}`)).join('')}</div>${list.length > cut.length ? `<div class="empty"><button class="btn alt" data-act="morerows">Mostra altre ${Math.min(80, list.length - cut.length)}</button></div>` : ''}` : `<div class="empty"><p>${ui.missing === 'own' ? `Non hai ancora carte di questo ${s.kind ? 'tipo' : 'set'}.` : s.kind ? 'Le hai tutte!' : 'Set completo!'}</p></div>`}`;
}

let mode = localStorage.getItem('mode') || (localStorage.getItem('many') === '1' ? 'many' : 'one'); // one, many (più carte insieme), check («Che carta è?»: riconosce e mostra tutto, senza aggiungere)
let many = mode === 'many';
let attach = null, pick = null, lastAdd = null; // attach: voce della collezione a cui stai facendo la foto
const recent = [], feed = []; // recent: aggiunte in questa sessione; feed: tutte le scansionate, anche quelle in dubbio
const latest = (id) => { feed.splice(0, feed.length, id, ...feed.filter((x) => x !== id)); };
const fresh = new Set(); // appena scansionate: in Collezione stanno in cima e sono segnate, anche se avevi un filtro
// diario: una voce per ogni copia aggiunta da quando hai aperto l'app, per il riepilogo
const diary = [];
const log = (id) => { diary.push(id); };
const unlog = (id) => { const i = diary.lastIndexOf(id); if (i >= 0) diary.splice(i, 1); };
const session = () => diary.map((id) => items.get(id)).filter(Boolean).map(info).filter(Boolean);
function justAdded(id) { fresh.add(id); recent.splice(0, recent.length, id, ...recent.filter((x) => x !== id)); latest(id); }
function scanView() {
  view.innerHTML = '';
  pick = null;
  if (many && !attach) return manyView();
  multi.stop();
  const target = attach && items.get(attach) ? cat.byId.get(items.get(attach).cid) : null;
  scan.start(view, {
    target, ready: tray, change: panel, guess: guessing, add: target ? saveShot : (c) => addScanned(c), doubt: keepDoubt, manual: searchSheet, mode: setMode, check: mode === 'check' && !target, have: (c) => owned().get(c.id) > 0,
    file: (found, make, r) => { if (found.length) addSheet(found[0], { alts: found.slice(1), scan: { make, clues: r.clues, cand: found.map((c) => c.id) } }); else { openSheet('', ''); ctxScan = { make }; searchSheet(); toast('Non la riconosco: cercala per nome'); } },
  });
}
function setMode(m) { if (m === mode) return; sound.wake(); mode = m; many = m === 'many'; localStorage.setItem('mode', m); scan.stop(); multi.stop(); scanView(); }
const row3 = (pic, text, end = '', cls = '') => `<div class="hit ${cls}">${pic}<div class="mid">${text}</div>${end ? `<div class="end">${end}</div>` : ''}</div>`;
// Mentre legge mostra già a chi sta pensando.
function guessing(card, p) {
  const box = view.querySelector('.info');
  if (!box || !card) return;
  if (box.dataset.guess !== card.id) { box.dataset.guess = card.id; box.innerHTML = row3(thumb(card).replace(' loading="lazy"', ''), `<small>Forse è</small><b>${esc(card.name)}</b><small>${esc(card.set.name)} · ${esc(cat.printed(card))}</small><i class="meter"><b></b></i>`, '', 'maybe'); }
  box.querySelector('.meter b').style.width = `${Math.max(8, Math.min(100, (p / trust.limit()) * 100))}%`;
}
function panel(phase, card, list) {
  const box = view.querySelector('.info');
  if (!box) return;
  box.dataset.guess = '';
  if (phase === 'search' && mode === 'check' && !attach && box.querySelector('.seen')) return; // la risposta resta finché non inquadri un'altra carta
  if (phase === 'search') { pick = null; box.innerHTML = attach ? '<p class="hint"><b>Rifai la foto</b><br>Inquadra la stessa carta</p>' : mode === 'check' ? '<p class="hint"><b>Inquadra una carta</b><br>Ti dico tutto, e se ce l’hai già</p>' : '<p class="hint"><b>Metti la carta nella cornice</b><br>Quando diventa verde è già in collezione</p>'; return; }
  if (phase === 'read') { pick = null; box.innerHTML = '<p class="hint"><b>La riconosco…</b><br>La confronto con 21.000 carte</p>'; return; }
  if (phase === 'choose') {
    pick = null;
    box.innerHTML = list.length ? `<div class="picks">${list.slice(0, 6).map((c) => `<button data-act="pick" data-id="${esc(c.id)}">${thumb(c)}<small><b>È questa?</b>${esc(c.set.name)}<br>${esc(cat.printed(c))}</small></button>`).join('')}</div>` : `<p class="hint"><b>Non riconosciuta</b><br>${mode === 'check' ? 'Prova con Cerca' : 'La foto è fra quelle da riconoscere meglio'}</p>`;
    return;
  }
  if (phase === 'ok') { box.innerHTML = row3(thumb(card), `<b>${esc(card.name)}</b><small>${esc(card.set.name)} · ${esc(cat.printed(card))}</small>`); return; }
  if (phase === 'seen') return seenPanel(box, card, true);
  const it = pick && pick.item && items.get(pick.item), n = owned().get(card.id) || 0, v = cat.variantOf(card, it ? it.v : ''), q = pr.quote(card, v);
  const price = q ? eur(q.value) : pr.stale(card, v) && navigator.onLine ? '…' : 'n.d.', text = (t) => `<b>${esc(card.name)}</b><small>${esc(card.set.name)} · ${esc(cat.printed(card))}</small><small>${t}</small>`;
  if (phase === 'again') { box.innerHTML = row3(thumb(card), text(`Già aggiunta${n > 1 ? ` · ne hai ${n}` : ''}`), `<button class="more" data-act="onemore">${icon('plus')}Un’altra copia</button>`); return; }
  box.innerHTML = `${row3(thumb(card).replace(' loading="lazy"', ''), text(`<span class="yes">✓ In collezione</span>${n > 1 ? ` · ne hai ${n}` : ''}`), `<strong>${price}${q ? '<small class="cmk">Cardmarket</small>' : ''}</strong><button data-act="undo">Annulla</button>`, 'done')}
    <div class="vers">${pick && pick.item ? `<button data-act="wrong">Non è lei?</button>` : ''}${card.variants.length > 1 && it ? card.variants.map((x) => `<button data-act="vers" data-id="${esc(x.key)}" aria-pressed="${x.key === it.v}">${esc(cat.variantLabel(x.key))}</button>`).join('') : ''}</div>`;
  if (pick && !pick.asked && navigator.onLine && pr.stale(card, v)) {
    pick.asked = true;
    pr.fetchCard(card).catch(() => {}).then(() => { if (scan.current() === card && pick && pick.card === card) panel('added', card, []); snapshot(); });
  }
}
// «Che carta è?»: si apre la scheda completa; qui sotto resta la risposta in breve, finché non inquadri un'altra carta.
const mineOf = (card) => rows().filter((r) => r.card === card).map((r) => `${r.it.qty > 1 ? `${r.it.qty} × ` : ''}${cat.variantLabel(r.v.key)}, ${r.it.cond}, ${LANG[r.it.lang] || r.it.lang}`);
let looked = null; // ultima scheda chiusa: se la stessa carta torna subito davanti, non la riapre
function seenPanel(box, card, open = false) {
  pick = { card };
  const own = owned(), n = own.get(card.id) || 0, q = pr.quote(card, card.variants[0]);
  box.innerHTML = `<div class="seen">${row3(thumb(card).replace(' loading="lazy"', ''), `<b>${esc(card.name)}</b><small>${esc(cat.printed(card))} · ${esc(card.set.name)}</small>${scheda.tags(card)}`, `<strong class="${n ? 'yes' : 'no'}">${n ? `Ne hai ${n}` : 'Ti manca'}</strong><small>${q ? `${eur(q.value)}<span class="cmk">Cardmarket</span>` : pr.stale(card, card.variants[0]) && navigator.onLine ? '…' : 'n.d.'}</small>`, 'done')}
    <div class="vers"><button data-act="full" aria-pressed="true">${icon('info')}Scheda</button><button data-act="keepit">${icon('plus')}${n ? 'Un’altra copia' : 'Aggiungi'}</button>${n ? '' : `<button data-act="wishit" aria-pressed="${wish.has(card.id)}">${icon('heart')}${wish.has(card.id) ? 'Nei desideri' : 'Desideri'}</button>`}</div></div>`;
  if (open && !(looked && looked.card === card && Date.now() - looked.at < 15000)) lookup(card);
  else if (navigator.onLine && pr.stale(card, card.variants[0]) && !card.asked) { card.asked = true; pr.fetchCard(card).catch(() => {}).then(() => paintSeen(card)); }
}
const paintSeen = (card) => { const box = view.querySelector('.info'); if (box && pick && pick.card === card && !pick.item && box.querySelector('.seen')) seenPanel(box, card); };
function lookup(card) {
  const g = scan.verdict(), l = g && g.first === card ? g.list : [];
  addSheet(card, { alts: l.filter((c) => c !== card).slice(0, 5), scan: { live: true, clues: l.length ? g.clues : null, cand: l.map((c) => c.id), make: (c) => (scan.current() === card ? scan.photo(c, true) : null) } });
}
async function wishIt() {
  const c = pick && pick.card, box = view.querySelector('.info');
  if (!c) return;
  if (wish.has(c.id)) { wish.delete(c.id); await store.del('wish', c.id); } else { const o = { cid: c.id }; wish.set(c.id, o); await store.put('wish', o); }
  seenPanel(box, c);
}
// La foto si salva solo se la carta è ancora davanti alla fotocamera.
const keepIt = () => { const c = pick && pick.card, gone = scan.current() !== c; if (c) { scan.say('Aggiunta'); return addScanned(c, gone, gone); } };
async function saveShot(card) {
  const it = items.get(attach);
  view.querySelector('.add').disabled = true;
  try {
    attach = null;
    sound.play('add');
    await keepPhoto(it.id, await scan.photo(card, true), true);
    tab = 'home'; render(); itemSheet(it.id); showMine(it.id);
  } catch (e) { toast('Salvataggio non riuscito: memoria piena?'); }
}
// La carta è sicura: entra subito in collezione; la foto si prepara e si salva subito dopo.
async function addScanned(card, byHand = false, noPhoto = false) {
  const g = scan.verdict(), sure = !byHand && g && g.clues && g.first === card;
  pick = { card };
  try {
    const f = { ...fromPile(card), ...(sure ? { clues: g.clues, cand: g.list.map((c) => c.id), seen: false } : judged(g, card)) };
    const shot = noPhoto ? Promise.resolve(null) : scan.photo(card), had = new Set(items.keys()), it = await addItem(card, f);
    lastAdd = { id: it.id, created: !had.has(it.id) };
    pick = { card, item: it.id };
    justAdded(it.id); log(it.id);
    fly(card);
    panel('added', card, []); tray();
    shot.then((c) => keepPhoto(it.id, c, false)).catch(() => toast('Carta aggiunta, ma la foto non è stata salvata'));
    return it;
  } catch (e) { sound.play('doubt'); toast('Salvataggio non riuscito: memoria piena?'); }
}
// Resta un dubbio: foto e possibili carte finiscono fra quelle da riconoscere meglio.
let doubted = '';
async function keepDoubt(list, g) {
  const id = doubted = uid(), shot = scan.photo(null);
  try {
    const c = await shot;
    if (!c) return;
    const mine = settled.get(id); // nel frattempo l'hai scelta tu: la foto è della carta
    if (mine) { settled.delete(id); return await keepPhoto(mine, c, false); }
    const flaw = c.flaw || '';
    await photos.save(id, c); c.width = 0;
    latest(id);
    await inbox.add({ id, at: Date.now(), state: list.length ? 'ask' : 'none', cand: list.map((x) => x.id), clues: g ? g.clues : null, flaw });
  } catch (e) { toast('Foto non salvata: memoria piena?'); }
}
const settled = new Map(); // dubbi risolti prima ancora di essere salvati: foto -> voce della collezione
// Scelta a mano mentre la carta è ancora inquadrata: risolve subito il dubbio.
async function pickNow(card) {
  if (mode === 'check' && !attach) { scan.choose(card); return; }
  const id = doubted, s = inbox.scans.get(id);
  doubted = '';
  scan.choose(card);
  if (!s) { const it = await addScanned(card, true, !!id); if (id && it) settled.set(id, it.id); return; }
  const it = await addItem(card, { ...fromPile(card), photo: id, ...judged({ clues: s.clues, first: cat.byId.get(s.cand[0]) }, card) });
  lastAdd = { id: it.id }; pick = { card, item: it.id };
  justAdded(it.id); log(it.id); learnPhoto(card.id, id);
  await inbox.take(id);
  panel('added', card, []); tray();
}
// Riconosciuta male: se si era unita a una copia che avevi già, prima le separa, così correggi solo questa.
async function wrongNow() {
  let it = pick && items.get(pick.item);
  if (!it) return;
  if (it.qty > 1) {
    const g = scan.verdict(), old = it.id;
    await store.put('items', { ...it, qty: it.qty - 1 }); items.set(it.id, { ...it, qty: it.qty - 1 });
    it = { ...it, id: uid(), qty: 1, photo: undefined, added: new Date().toISOString(), clues: g ? g.clues : undefined, cand: g ? g.list.map((c) => c.id) : undefined };
    await store.put('items', it); items.set(it.id, it); justAdded(it.id); unlog(old); log(it.id);
    lastAdd = { id: it.id }; pick.item = it.id;
  }
  fixSheet(it.id);
}
async function setVersion(key) {
  const old = pick && items.get(pick.item);
  if (old && old.qty > 1) { // le altre copie restano com'erano
    const v = old.v, up = { ...old, qty: old.qty - 1 };
    if (key === v) return;
    items.set(old.id, up); await store.put('items', up);
    const it = await addItem(pick.card, { v: key, cond: old.cond, lang: old.lang, qty: 1, buy: old.buy });
    lastAdd = { id: it.id }; pick.item = it.id; justAdded(it.id); unlog(old.id); log(it.id);
    panel('added', pick.card, []); tray();
    return;
  }
  const it = pick && items.get(pick.item);
  if (!it) return;
  const up = { ...it, v: key, chk: false };
  items.set(it.id, up); await store.put('items', up);
  panel('added', pick.card, []); tray(); snapshot();
}
async function oneMore() { const c = scan.current(); if (c) { scan.choose(c); await addScanned(c); } }
// Hai visto la carta e premuto «Aggiungi»: è una conferma, o una correzione se il primo nome proposto era un altro.
function judged(g, card) { // solo quando scegli tu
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
  const flaw = canvas.flaw || '';
  if (it.seen) learnLook(it.cid, canvas);
  canvas.width = 0;
  const now = items.get(itemId);
  if (!now) return photos.remove(id); // annullata nel frattempo
  const up = { ...now, photo: id, flaw };
  document.querySelectorAll('[data-face]').forEach((e) => { if (e.dataset.face === up.cid && !e.querySelector('img')) e.insertAdjacentHTML('beforeend', `<img alt="" data-photo="${esc(id)}">`); });
  if (!flaw) delete up.flaw;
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
  multi.start(view, { mode: setMode, ready: tray, done: pageDone }, scan.ICON);
}
async function pageDone(found, pic) {
  const box = view.querySelector('.info'), ctl = view.querySelector('.ctl'), good = found.filter((f) => f.card);
  const again = (t) => { ctl.innerHTML = `<button class="add next">${t}</button>`; tray(); ctl.querySelector('.next').onclick = manyView; };
  if (!good.length) { box.innerHTML = '<p class="hint"><b>Non ho trovato carte</b><br>Lascia vedere tutti i bordi, evita i riflessi e riprova.</p>'; return again('Riprova'); }
  const ids = good.map((f) => f.card.id), same = ids.filter((id) => lastPage.includes(id)).length;
  if (same > 1 && same >= ids.length * 0.6) {
    const ok = await new Promise((r) => {
      box.innerHTML = '<p class="hint"><b>Sembrano le stesse di prima</b><br>Le aggiungo di nuovo come doppioni?</p>';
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
        const had = new Set(items.keys());
        const it = await addItem(f.card, { ...fromPile(f.card), clues: f.clues, cand, seen: false });
        mine.items.push(it.id);
        justAdded(it.id); log(it.id);
        if (!had.has(it.id)) todo.push({ f, item: it.id });
        worth += info(it).price;
      } else {
        const id = uid();
        await inbox.add({ id, at: Date.now(), state: 'ask', cand, clues: f.clues });
        mine.scans.push(id); latest(id);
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
        else if (inbox.scans.has(id) || [...items.values()].some((x) => x.photo === id)) { const s = inbox.scans.get(id); await photos.save(id, photo); if (s && photo.flaw) { s.flaw = photo.flaw; await store.put('scans', s); } inboxChanged(); }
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
  const a = mine.items.length, q = mine.scans.length;
  box.innerHTML = `<p class="hint"><b>${a ? `${plural(a, 'carta aggiunta', 'carte aggiunte')}${worth ? ` · ${eur(worth)} su Cardmarket` : ''}` : 'Da riconoscere meglio'}</b><br>${q ? `${q} da riconoscere meglio` : 'Tutte riconosciute'}${todo.length ? '<br><small class="work">Salvo le foto…</small>' : ''}</p>
    <div class="vers">${q ? `<button data-act="inbox" aria-pressed="true">${icon('check')}Sistema ora</button>` : ''}<button data-act="undopage">${icon('undo')}Annulla queste</button></div>`;
  again('Altre carte');
  sound.play(q ? 'doubt' : 'add');
  updatePrices();
}
async function undoPage() {
  const b = batch;
  batch = null; lastPage = [];
  if (!b) return;
  for (const id of b.items) {
    const it = items.get(id);
    unlog(id);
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
  const n = lastAdd.n || 1;
  if (it.qty > n) { const up = { ...it, qty: it.qty - n }; items.set(it.id, up); await store.put('items', up); } else {
    items.delete(it.id); await store.del('items', it.id); await photos.remove(it.photo);
    recent.splice(recent.indexOf(it.id), 1);
  }
  unlog(it.id);
  lastAdd = null;
  sound.play('undo');
  await snapshot();
  scan.removed(); tray();
  if (mode === 'check' && pick) { scan.say(owned().get(pick.card.id) ? 'Ce l’hai già' : 'Ti manca!'); panel('seen', pick.card, []); }
}
// La carta vola nel vassoio.
function fly(card) {
  const from = view.querySelector('.hit .thumb'), to = view.querySelector('.snapd');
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
// Le carte appena scansionate, dalla più recente: spunta verde se sono in collezione, punto di domanda se resta un dubbio.
function tray() {
  paintPile();
  const b = view.querySelector('.strip');
  if (!b) return;
  const l = feed.map((id) => ({ id, it: items.get(id), s: inbox.scans.get(id) })).filter((x) => x.it || x.s), ask = l.filter((x) => x.s).length, qty = l.length - ask;
  if (!l.length) { b.innerHTML = '<p class="mute">Qui vedrai le carte appena scansionate</p>'; return; }
  b.innerHTML = `<button class="sum" data-act="inbox"><b>${qty}</b><small>${qty === 1 ? 'aggiunta' : 'aggiunte'}</small>${ask ? `<em>${ask} in dubbio</em>` : ''}</button>${l.slice(0, 40).map((x) => (x.it
    ? `<button class="snapd" data-act="item" data-id="${esc(x.id)}" aria-label="${esc(cat.byId.get(x.it.cid).name)}, in collezione">${thumb(cat.byId.get(x.it.cid))}<i class="mark">${x.it.qty > 1 ? `×${x.it.qty}` : '✓'}</i></button>`
    : `<button class="snapd" data-act="scan" data-id="${esc(x.id)}" aria-label="Da riconoscere meglio"><span class="thumb"><img data-photo="${esc(x.id)}" alt=""></span><i class="mark ask">?</i></button>`)).join('')}`;
}
function inboxChanged() {
  if (sheetKind === 'inbox') inboxSheet(true);
  const b = view.querySelector('#todo');
  if (b) b.innerHTML = todoHtml();
  badge();
  tray();
}
const todoHtml = () => {
  const l = inbox.toConfirm(), n = l.length;
  return n ? `<button class="todo" data-act="inbox"><span class="fan">${l.slice(-3).map((s) => `<img data-photo="${esc(s.id)}" alt="">`).join('')}</span><span class="mid"><b>${plural(n, 'carta da riconoscere meglio', 'carte da riconoscere meglio')}</b><small>Non ${n === 1 ? 'è ancora' : 'sono ancora'} in collezione: scegli tu qual è</small></span><strong>Sistema</strong></button>` : diary.length ? lastHtml() : '';
};
const lastHtml = () => { const r = sum(); return r.n ? `<button class="todo last" data-act="inbox"><span class="mid"><b>${plural(r.n, 'carta scansionata', 'carte scansionate')} · ${eur(r.worth)}</b><small>${r.fresh ? plural(r.fresh, 'nuova', 'nuove') : 'Nessuna nuova'}${r.doubles ? `, ${plural(r.doubles, 'doppione', 'doppioni')}` : ''}</small></span><strong>Riepilogo</strong></button>` : ''; };
// Cerchio rosso sulla scheda Collezione, come per la posta da leggere: quante carte aspettano una tua conferma.
function badge() {
  const n = inbox.toConfirm().length, t = document.querySelector('#tabs [data-tab=home]');
  let i = t.querySelector('.badge');
  if (!n) { if (i) i.remove(); t.removeAttribute('aria-label'); return; }
  if (!i) { i = document.createElement('i'); i.className = 'badge alert'; t.append(i); }
  const s = n > 99 ? '99+' : String(n);
  if (i.textContent !== s) { i.textContent = s; i.classList.remove('pop'); void i.offsetWidth; i.classList.add('pop'); }
  t.setAttribute('aria-label', `Collezione, ${plural(n, 'carta', 'carte')} da confermare`);
}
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
  const c = await confirmAs(id);
  if (!c) return;
  toast(`${c.name} confermata`);
  if (tab !== 'scan') render(true); else tray();
}
let undoQuick = null; // annulla l'ultima conferma rapida
async function confirmAs(id, card, v) {
  const s = inbox.scans.get(id), first = s && cat.byId.get(s.cand[0]), c = card || first;
  if (!c) return null;
  const before = [...items.values()].map((i) => [i.id, i]), f = { ...fromPile(c), photo: id, seen: true, ...(c === first && s.clues ? { clues: s.clues } : {}), ...(s.flaw ? { flaw: s.flaw } : {}) };
  if (v) { f.v = v; delete f.chk; }
  const it = await addItem(c, f), old = new Map(before).get(it.id);
  if (s.clues && first && !c.twins && !first.twins) trust.learn(id, s.clues, c === first);
  learnPhoto(c.id, id);
  justAdded(it.id); log(it.id);
  sound.play('add');
  await inbox.take(id);
  undoQuick = async () => {
    undoQuick = null;
    unlog(it.id);
    const now = items.get(it.id);
    if (now && now.qty > 1) { const up = { ...now, qty: now.qty - 1 }; if (old && !old.photo) delete up.photo; items.set(up.id, up); await store.put('items', up); } else if (now) { items.delete(it.id); await store.del('items', it.id); recent.splice(recent.indexOf(it.id), 1); }
    trust.unlearn(id);
    await inbox.back(s); await snapshot();
    sound.play('undo');
  };
  return c;
}
/* ---- conferme una dopo l'altra: a destra è lei, a sinistra dopo ---- */
let later = new Set();
function quickStart() { later = new Set(); undoQuick = null; quick(); }
function quick(id, at = 0, v = '', picked = false) {
  const q = inbox.toConfirm().filter((s) => !later.has(s.id)), s = id ? inbox.scans.get(id) : q[0];
  if (!s) return inboxSheet();
  const cs = s.cand.map((c) => cat.byId.get(c)).filter(Boolean), c = cs[at], left = q.length, more = c && c.twins ? [...new Set([...cs, ...c.twins])] : cs, two = c && c.variants.length > 1, open = c && c.twins && !picked; // originale o ristampa: decidi sempre tu
  const pre = c && pile.version(c, DEF.v);
  if (two && !v && !pre.chk) v = pre.v;
  openSheet(`${head(left > 1 ? `Ne restano ${left}` : 'L’ultima')}
    <div class="duel"><div class="cmp"><button data-act="zoom" data-id="${esc(s.id)}">${mine(s.id)}<small>La tua${s.flaw === 'blur' ? ', sfocata' : s.flaw ? ', con un riflesso' : ''}</small></button><div>${c ? official(c).replace(' loading="lazy"', '') : '<span class="thumb">?</span>'}<small>Catalogo</small></div></div><i class="say no">Dopo</i><i class="say ok">È lei</i>
    <p class="who"><b>${c ? esc(c.name) : 'Non riconosciuta'}</b><small>${c ? `${esc(c.set.name)} · ${esc(cat.printed(c))} · ${esc(cat.RARITY[c.rarity] || c.rarity)}` : 'Cercala per nome, oppure lasciala per dopo'}</small></p></div>
    ${open ? '<p class="check">Esistono originale e ristampa con lo stesso numero. Guarda il logo dell’anniversario e scegli qui sotto.</p>' : ''}
    ${two && !open ? `<div class="wrap mid">${c.variants.map((x) => `<button class="chip" data-v="${esc(x.key)}" aria-pressed="${x.key === v}">${esc(cat.variantLabel(x.key))}</button>`).join('')}</div>` : ''}
    <div class="duo2"><button class="btn alt" id="qno">Dopo</button><button class="btn" id="qok" ${c && !open ? '' : 'disabled'}>${icon('check')}È lei</button></div>
    ${more.length > 1 ? `<p class="mute">${open ? 'Tocca quella giusta' : 'Non è lei? Tocca quella giusta'}</p><div class="others">${more.filter((x) => open || x !== c).map((x) => `<button data-c="${esc(x.id)}">${thumb(x)}<small>${esc(x.set.code || x.set.id)} ${esc(cat.printed(x))}</small></button>`).join('')}</div>` : ''}
    <div class="links"><button data-act="search">${icon('find')}Cerca</button><button data-act="discard" data-id="${esc(s.id)}">${icon('trash')}Elimina</button>${undoQuick ? `<button id="qundo">${icon('undo')}Annulla l’ultima</button>` : ''}</div>`, 'quick');
  ctxScan = s;
  const ok = async () => { if (!c || open || busyQ) return; busyQ = true; try { await confirmAs(s.id, c, v); behind(); } catch (e) { toast('Salvataggio non riuscito: memoria piena?'); } finally { busyQ = false; } quick(); }, no = () => { later.add(s.id); quick(); };
  sheet.querySelector('#qok').onclick = ok; sheet.querySelector('#qno').onclick = no;
  sheet.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => { v = b.dataset.v === v ? '' : b.dataset.v; sheet.querySelectorAll('[data-v]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.v === v)); }; });
  sheet.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { const x = cat.byId.get(b.dataset.c); let i = s.cand.indexOf(x.id); if (i < 0) { i = s.cand.length; s.cand.push(x.id); } quick(s.id, s.cand.map((k) => cat.byId.get(k)).filter(Boolean).indexOf(x), '', true); }; });
  const u = sheet.querySelector('#qundo');
  if (u) u.onclick = async () => { u.disabled = true; if (undoQuick) await undoQuick(); behind(); quick(); };
  drag(sheet.querySelector('.duel'), c && !open ? ok : null, no);
}
let busyQ = false;
const behind = () => { if (tab === 'scan') tray(); else render(true); }; // la schermata sotto il foglio
function drag(box, ok, no) {
  let x = 0, y = 0, dx = 0, on = 0;
  const show = (t) => { box.style.transition = t ? 'transform .2s ease-out' : 'none'; box.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 40}deg)` : ''; box.dataset.go = dx > 70 && ok ? 'ok' : dx < -70 ? 'no' : ''; };
  box.onpointerdown = (e) => { x = e.clientX; y = e.clientY; dx = 0; on = 1; };
  box.onpointermove = (e) => {
    if (!on) return;
    dx = e.clientX - x;
    if (on === 1) { if (Math.abs(dx) < 10 && Math.abs(e.clientY - y) < 10) { dx = 0; return; } if (Math.abs(e.clientY - y) > Math.abs(dx)) { on = 0; dx = 0; return; } on = 2; box.setPointerCapture(e.pointerId); }
    show(false);
  };
  box.onpointerup = box.onpointercancel = (e) => {
    if (on !== 2) { on = 0; return; }
    const go = e.type === 'pointerup' ? box.dataset.go : '';
    on = 0; box.dataset.moved = 1; setTimeout(() => { delete box.dataset.moved; }, 300);
    dx = go ? Math.sign(dx) * innerWidth * 1.2 : 0; show(true);
    if (go) setTimeout(go === 'ok' ? ok : no, 170);
  };
  box.addEventListener('click', (e) => { if (box.dataset.moved) { e.stopPropagation(); e.preventDefault(); } }, true);
}
/* ---- versioni da verificare, tutte in una schermata ---- */
function versionSheet() {
  const l = [...new Map(session().filter((r) => r.it.chk && r.card.variants.length > 1).map((r) => [r.it.id, r])).values()];
  openSheet(`${head('Che versione sono?')}<p class="mute" style="margin-bottom:8px">Le reverse brillano ovunque tranne che nel disegno. Hanno lo stesso numero ma un prezzo diverso.</p>
    <div class="list bleed">${l.map((r) => `<div class="item vrow">${thumb(r.card)}<span class="mid"><b>${esc(r.card.name)}${r.it.qty > 1 ? ` ×${r.it.qty}` : ''}</b><span class="wrap">${r.card.variants.map((v) => `<button class="chip" data-i="${esc(r.it.id)}" data-v="${esc(v.key)}" aria-pressed="false">${esc(cat.variantLabel(v.key))}</button>`).join('')}</span></span></div>`).join('')}</div>
    <div class="stack"><button class="btn" data-act="inbox">${icon('check')}Fatto</button></div>`);
  sheet.querySelectorAll('[data-i]').forEach((b) => { b.onclick = async () => {
    const it = items.get(b.dataset.i);
    if (!it) return;
    const up = { ...it, v: b.dataset.v }; delete up.chk;
    items.set(up.id, up); await store.put('items', up);
    b.parentNode.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', x === b));
    snapshot(); tray();
  }; });
}
function flawSheet() {
  const l = [...new Map(session().filter((r) => r.it.flaw).map((r) => [r.it.id, r])).values()];
  openSheet(`${head('Foto da rifare')}<p class="mute" style="margin-bottom:8px">La carta è già in collezione: è solo la tua foto a non essere venuta bene.</p>
    <div class="list bleed">${l.map((r) => `<div class="item vrow"><span class="thumb"><img data-photo="${esc(r.it.photo)}" alt=""></span><span class="mid"><b>${esc(r.card.name)}</b><small>${r.it.flaw === 'blur' ? 'sfocata' : 'con un riflesso'}</small></span><button class="chip" data-act="shoot" data-id="${esc(r.it.id)}">${icon('camera')}Rifai</button></div>`).join('')}</div>`);
}
/* ---- riepilogo di quanto hai scansionato ---- */
const sum = () => pile.recap(session().map((r) => ({ cid: r.card.id, price: r.price })), owned(), (id) => cat.byId.get(id));
function recapHtml() {
  const s = session();
  if (!s.length) return '';
  const r = sum(), best = r.best && r.best.price >= 0.5 && cat.byId.get(r.best.cid), chk = new Set(s.filter((x) => x.it.chk && x.card.variants.length > 1).map((x) => x.it.id)).size, bad = new Set(s.filter((x) => x.it.flaw).map((x) => x.it.id)).size;
  return `<div class="stats recap">${[[r.n, r.n === 1 ? 'carta' : 'carte'], [eur(r.worth, true), 'valore'], [r.fresh, r.fresh === 1 ? 'nuova' : 'nuove'], [r.doubles, r.doubles === 1 ? 'doppione' : 'doppioni']].map(([a, b]) => `<div><b>${a}</b>${b}</div>`).join('')}</div>${r.worth ? '<p class="mute">Valori secondo i prezzi Cardmarket.</p>' : ''}
    ${best ? `<button class="best" data-act="item" data-id="${esc(s.find((x) => x.card === best).it.id)}">${thumb(best)}<span class="mid"><small>La più preziosa</small><b>${esc(best.name)}</b></span><strong>${eur(r.best.price)}</strong></button>` : ''}
    ${r.sets.map((x) => `<button class="prog" data-act="openset" data-id="${esc(x.set.id)}"><span><b>${esc(x.set.name)}</b><small>+${x.up} · ${x.n} su ${x.all}</small></span><i><b style="width:${(x.n / x.all) * 100}%"></b></i></button>`).join('')}
    ${chk ? `<button class="btn alt" data-act="versions">${icon('ask')}${plural(chk, 'versione da scegliere', 'versioni da scegliere')}</button>` : ''}${bad ? `<button class="btn alt" data-act="flaws">${icon('camera')}${plural(bad, 'foto da rifare', 'foto da rifare')}</button>` : ''}`;
}
function inboxSheet(keep) {
  const y = keep === true ? sheet.scrollTop : 0, ask = inbox.toConfirm(), done = recent.map((id) => items.get(id)).filter(Boolean).map(info).filter(Boolean);
  const sec = (h, l) => (l.length ? `${h ? `<h3 class="sec">${h}</h3>` : ''}<div class="list bleed">${l.join('')}</div>` : '');
  openSheet(`${head(diary.length ? 'Riepilogo' : 'Da riconoscere meglio')}${recapHtml()}
    ${ask.length ? `<button class="btn" data-act="quick">${icon('check')}Conferma ${ask.length === 1 ? 'quella in dubbio' : `le ${ask.length} in dubbio`}</button>` : ''}
    ${sec(diary.length ? 'Da riconoscere meglio' : '', ask.map(scanRow))}${ask.length ? `<p class="mute" style="margin:8px 0 14px">Sopra il ${percent(trust.limit())} le carte entrano da sole. La soglia si adatta alle tue conferme.</p>` : ''}
    ${sec('Aggiunte adesso', done.map(itemRow))}
    ${ask.length + done.length ? '' : '<div class="empty"><p>Le carte che aggiungi scansionando compaiono qui.</p></div>'}`, 'inbox');
  sheet.scrollTop = y;
  if (keep !== true && diary.length) updatePrices(); // le carte appena confermate possono non avere ancora il prezzo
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
const nextScan = (kind) => (kind === 'quick' ? quick() : inbox.toConfirm().length ? inboxSheet() : closeSheet());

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
    <section class="pane"><h2>${icon('info')}Godpack ${VERSION}</h2><p class="mute">Versione del ${DATE}. <span id="fresh" role="status"></span></p><button class="btn alt" data-act="check">${icon('refresh')}Controlla aggiornamenti</button></section>
    <section class="pane"><h2>${icon('save')}Copia di sicurezza</h2><p class="mute">Collezione e foto vivono su questo iPhone. Salva una copia ogni tanto in File o iCloud${!PC || sync.config() ? '' : ', oppure collega un repository qui sotto'}.</p>
      <button class="btn" data-act="backup" ${own || wish.size ? '' : 'disabled'}>${icon('save')}Salva una copia con le foto</button><button class="btn alt" data-act="backupdata" ${own || wish.size ? '' : 'disabled'}>${icon('save')}Salva solo i dati (file piccolo)</button><label class="btn alt">${icon('load')}Ripristina una copia<input type="file" hidden id="restore"></label></section>
    ${PC ? `<section class="pane" id="sync">${syncHtml()}</section>` : ''}
    <section class="pane"><h2>${icon('table')}Inventario</h2><p class="mute">Esporta l'elenco per Excel o Numbers.</p><button class="btn alt" data-act="csv" ${own ? '' : 'disabled'}>${icon('table')}Esporta CSV</button></section>
    <section class="pane"><h2>${icon('euro')}Prezzi</h2><p class="mute">Prezzi della <a href="https://www.cardmarket.com/it/Pokemon/Data/Price-Guide" target="_blank" rel="noopener">guida giornaliera di Cardmarket</a>, letta tramite TCGdex. Si aggiorna da sola quando apri l'app.</p><button class="btn alt" data-act="refresh">${icon('refresh')}Aggiorna i prezzi ora</button></section>
    <section class="pane"><h2>${icon('image')}Immagini e testi ufficiali</h2><p class="mute">${media.on() ? 'Attivi: li carico da TCGdex e PokeAPI, archivi non ufficiali. Spegnendoli cancello le immagini salvate su questo iPhone.' : 'Spenti: vedi le tue foto, oppure nome e numero della carta.'}</p><button class="btn alt" data-act="${media.on() ? 'mediaoff' : 'media'}">${media.on() ? 'Spegni' : 'Attiva…'}</button></section>
    <section class="pane"><h2>${icon('eye')}Riconoscimento</h2><p class="mute">Una carta entra da sola in collezione quando sono sicuro (affidabilità attorno al <b>${percent(trust.limit())}</b>), altrimenti va fra quelle da riconoscere meglio. ${st.right + st.wrong ? `Ho imparato da ${plural(st.right, 'conferma', 'conferme')} e ${plural(st.wrong, 'correzione', 'correzioni')}.` : 'La soglia si adatta alle tue conferme e correzioni.'}</p>
      <button class="btn alt" data-act="inbox">${icon('check')}Da riconoscere meglio (${inbox.toConfirm().length})</button>${st.right + st.wrong ? `<button class="btn alt" data-act="forget">${icon('undo')}Azzera l’apprendimento</button>` : ''}</section>
    <section class="pane"><h2>${icon('book')}Limiti del catalogo</h2><p class="mute">L’elenco delle carte viene da TCGdex, un archivio libero curato da volontari. Non è completo:</p>
      <ul class="facts"><li><b id="noimg">…</b> non hanno immagine: le riconosco solo leggendo nome e numero. Mancano soprattutto promo, Trionfo dei Draghi, kit per principianti, McDonald’s e parte di Aquapolis e Skyridge.</li>
      <li><b>${plural(lim.en, 'carta', 'carte')}</b> sono presenti solo in inglese: spesso non sono mai uscite in italiano, a volte manca la traduzione.</li>
      <li><b>${plural(lim.nocm, 'carta', 'carte')}</b> non sono collegate a Cardmarket: il prezzo resta «n.d.».</li>
      <li><b>${plural(lim.shared, 'carta', 'carte')}</b> hanno versioni diverse sotto lo stesso prodotto Cardmarket: normale e reverse usano la stessa scheda prezzi.</li>
      <li>I prezzi sono di ieri o di oggi, non in tempo reale, e mescolano lingue e condizioni.</li></ul>
      <h2>${icon('bulb')}Come migliorarlo</h2><ul class="facts"><li>Scansiona e conferma le carte senza immagine: la tua foto diventa il riferimento e la volta dopo le riconosco dal disegno. <span id="taught"></span></li>
      <li>Per le carte di pregio imposta «Il tuo prezzo» dalla scheda.</li>
      <li>Segnala a TCGdex le immagini e i dati mancanti: la correzione arriva a tutti. <a class="back" href="https://github.com/tcgdex/cards-database/issues" target="_blank" rel="noopener">Apri una segnalazione</a></li></ul></section>
    <section class="pane"><h2>${icon('info')}Informazioni</h2><p class="mute">Catalogo di ${cat.cards.length.toLocaleString('it-IT')} carte da TCGdex${cat.info.made ? `, aggiornato il ${cat.info.made}` : ''}. Ultima espansione: ${esc(cat.info.last.name)}. Le nuove espansioni arrivano con gli aggiornamenti dell’app. Il riconoscimento avviene sul telefono: le foto escono dal telefono solo se colleghi un repository. App amatoriale, gratuita e non ufficiale, non affiliata a Nintendo, The Pokémon Company, Cardmarket o TCGdex. Nomi, marchi, immagini e testi delle carte sono dei rispettivi titolari; i prezzi sono di Cardmarket, tramite TCGdex.</p><p><a class="back" href="LICENZE-TERZE-PARTI.txt" target="_blank" rel="noopener">Licenze: che cosa puoi riusare</a></p></section><p class="version">Godpack ${VERSION} · ${DATE}<br><span id="fresh">${navigator.onLine ? 'Controllo aggiornamenti…' : 'Sei offline'}</span></p>`;
  bindSync();
  checkUpdate();
  art.load().then(() => { const n = view.querySelector('#noimg'), t = view.querySelector('#taught'); if (n) n.textContent = plural(art.missing(), 'carta', 'carte'); if (t && art.taught()) t.textContent = `Ne ho già imparate ${art.taught()}.`; }).catch(() => { const n = view.querySelector('#noimg'); if (n) n.textContent = 'Alcune carte'; });
  view.querySelector('#restore').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
}

// Chiede se caricare il materiale ufficiale: al primo avvio e quando vuoi, da Altro o dalla scheda di una carta.
function mediaSheet() {
  openSheet(`<div class="shead"><h2>Immagini e testi ufficiali</h2></div>
    <p>Godpack non contiene le immagini delle carte. Se vuoi, può caricarle insieme ai testi delle carte e del Pokédex da due archivi gratuiti, TCGdex e PokeAPI.</p>
    <p>Sono opere di Nintendo e The Pokémon Company e questi archivi <b>non sono ufficiali</b>. Attivale solo per uso personale.</p>
    <p class="mute">Se dici di no vedi le tue foto, oppure nome e numero. Riconoscimento, inventario e prezzi restano uguali; il ritaglio delle foto può essere un po’ meno preciso. Puoi cambiare idea in Altro.</p>
    <button class="btn alt" data-act="mediaon">Sì, attiva</button><button class="btn alt" data-act="mediaoff">No, senza immagini ufficiali</button>`, 'media');
}
async function setMedia(v) {
  const had = media.on();
  const done = media.set(v);
  if (!sheet.hidden) closeSheet();
  if (tab !== 'scan') render(true);
  await done;
  toast(v ? 'Immagini e testi ufficiali attivi' : had ? 'Spenti: ho tolto le immagini salvate' : 'Spenti. Puoi attivarli in Altro');
}

/* ---------- pannelli ---------- */
let sheetToken = 0;
let here = null, goBack = null; // here: riapre la scheda che stai guardando; goBack: quella da cui sei arrivato
let sheetKind = '', ctxScan = null; // ctxScan: foto in attesa di un nome
function openSheet(html, kind = '') { sheetToken++; sheetKind = kind; ctxScan = null; fixing = null; here = goBack = null; scan.pause(true); sheet.innerHTML = html; sheet.hidden = shade.hidden = false; sheet.scrollTop = 0; return sheetToken; }
function closeSheet() { if (sheetKind === 'media' && !media.asked()) { setMedia(false); return; } if (ctxScan && ctxScan.live && pick) looked = { card: pick.card, at: Date.now() }; here = goBack = null; sheetToken++; sheetKind = ''; ctxScan = null; fixing = null; if (tab === 'scan' && !many) { if (view.querySelector('video')) scan.pause(false); else scanView(); } sheet.hidden = shade.hidden = true; sheet.innerHTML = ''; }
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
const top = (c, p, photo) => `${photo ? `<div class="cmp"><button data-act="zoom" data-id="${esc(photo)}">${mine(photo)}<small>La tua</small></button><div>${official(c)}<small>Catalogo</small></div></div>` : ''}<div class="top">${photo ? '' : `<div class="pic">${thumb(c, 'high')}</div>`}<div><h3>${esc(c.name)}</h3><p class="mute">${esc(c.set.name)}<br>${esc(cat.printed(c))} · ${esc(cat.RARITY[c.rarity] || c.rarity)}</p><p class="price" id="p">${p}</p><p id="pc"></p></div></div>`;
const variantField = (c, sel) => (c.variants.length > 1 ? `<div class="field"><span>Versione</span><div class="wrap">${c.variants.map((v) => `<button class="chip" data-v="${esc(v.key)}" aria-pressed="${v.key === sel}">${esc(cat.variantLabel(v.key))}</button>`).join('')}</div></div>` : `<div class="field"><span>Versione</span>${esc(cat.variantLabel(sel))}</div>`);
const opts = (o, s) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === s ? 'selected' : ''}>${o === COND ? `${k} · ${v}` : v}</option>`).join('');
const fields = (f) => `<div class="two"><div class="field"><label for="cond">Condizione</label><select id="cond">${opts(COND, f.cond)}</select></div><div class="field"><label for="lang">Lingua</label><select id="lang">${opts(LANG, f.lang)}</select></div></div>
  <div class="two"><div class="field"><span>Quantità</span><div class="step"><button data-step="-1" aria-label="Meno">−</button><output id="qty">${f.qty}</output><button data-step="1" aria-label="Più">+</button></div></div>
  <div class="field"><label for="buy">Pagata, cad. (€)</label><input id="buy" inputmode="decimal" placeholder="facoltativo" value="${f.buy != null ? String(f.buy).replace('.', ',') : ''}"></div></div>`;
const statsHtml = (q) => (q ? `<div class="stats">${[['Minimo', q.low], ['1 giorno', q.avg1], ['7 giorni', q.avg7], ['30 giorni', q.avg30]].map(([l, n]) => `<div><b>${n ? eur(n, true) : '–'}</b>${l}</div>`).join('')}</div><p class="mute">${cmDay(q.d)}.${q.shared ? ' È quello della versione base: questa versione non è distinta.' : ''}</p>` : '');

function bindForm(f, onVariant, onQty = () => {}) {
  sheet.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => { f.v = b.dataset.v; sheet.querySelectorAll('[data-v]').forEach((x) => x.setAttribute('aria-pressed', x === b)); onVariant(); }; });
  sheet.querySelectorAll('[data-step]').forEach((b) => { b.onclick = () => { f.qty = Math.max(1, Math.min(999, f.qty + Number(b.dataset.step))); sheet.querySelector('#qty').textContent = f.qty; onQty(); }; });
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
const DEF = { cond: localStorage.getItem('cond') || 'NM', lang: localStorage.getItem('lang') || 'IT', v: '' }; // come sono le carte della pila; la versione vale finché l'app è aperta
if (!COND[DEF.cond]) DEF.cond = 'NM';
if (!LANG[DEF.lang]) DEF.lang = 'IT';
const fromPile = (card) => { const x = pile.version(card, DEF.v); return { v: x.v, cond: DEF.cond, lang: DEF.lang, qty: 1, buy: null, ...(x.chk ? { chk: true } : {}) }; };
const paintPile = () => view.querySelectorAll('.pile').forEach((b) => { b.innerHTML = `${icon('copies')}<span>${DEF.cond} ${DEF.lang}${DEF.v ? `<br>${pile.VERSIONS[DEF.v]}` : ''}</span>`; });
function pileSheet() {
  const row = (k, t, o, f = (a, b) => b) => `<div class="field"><span>${t}</span><div class="wrap">${Object.entries(o).map(([v, l]) => `<button class="chip" data-k="${k}" data-to="${v}" aria-pressed="${DEF[k] === v}">${f(v, l)}</button>`).join('')}</div></div>`;
  openSheet(`${head('Questa pila')}<p class="mute" style="margin-bottom:12px">Le prossime carte entrano così. Una singola carta la correggi quando vuoi.</p>
    ${row('cond', 'Condizione', COND, (k, t) => `${k} · ${t}`)}${row('lang', 'Lingua', LANG)}${row('v', 'Versione', pile.VERSIONS)}
    <p class="mute">Se una carta non esiste nella versione scelta, la segno da verificare.</p><div class="stack"><button class="btn" data-act="close">${icon('check')}Fatto</button></div>`);
  sheet.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => {
    const { k, to } = b.dataset;
    DEF[k] = to; if (k !== 'v') localStorage.setItem(k, to);
    sheet.querySelectorAll(`[data-k=${k}]`).forEach((x) => x.setAttribute('aria-pressed', x === b));
    paintPile();
  }; });
}

// Scheda di una carta del catalogo: tutto quello che si sa, se ce l'hai, e il modulo per aggiungerla.
// scan: foto da confermare ({ id }), foto scelta dal telefono ({ make }) o carta inquadrata in «Che carta è?» ({ live }).
function addSheet(card, { alts = [], scan: s = null, back = null } = {}) {
  const ask = s && !s.live, f = s ? fromPile(card) : { ...fromPile(card), v: card.variants[0].key }, own = owned(), have = own.get(card.id) || 0;
  delete f.chk; // qui la versione si vede e la scegli tu
  const others = alts.length ? `<p class="mute" style="margin-bottom:6px">Non è lei? Scegli tra le simili</p><div class="alts">${alts.map((c) => cell(c, 1, `${esc(c.set.code || c.set.id)} ${esc(cat.printed(c))}`, 'alt')).join('')}</div>` : '';
  const token = openSheet(`${head(ask ? 'È questa?' : back ? `<button class="back" data-act="back">‹ Indietro</button>` : 'Che carta è')}${top(card, '…', s && s.id)}<div id="tags">${scheda.tags(card)}</div>
    ${scheda.verdict(card, mineOf(card), own)}
    ${s && s.dup ? '<p class="mute" style="margin-bottom:10px">Somiglia molto all’ultima fotografata: aggiungila solo se è una seconda copia.</p>' : ''}
    ${card.twins ? `<div class="twin"><b>Originale o ristampa?</b><p>La ristampa porta il numero dell'originale, ma il valore cambia molto. Se sulla tua carta c'è il logo ${[...new Set((card.reprint ? [card] : card.twins).map((c) => (/30/.test(c.set.name) ? 'dei 30 anni' : 'dei 25 anni')))].join(' o ')}, è la ristampa.</p><div class="wrap">${[card, ...card.twins].sort((a, b) => (a.set.date < b.set.date ? -1 : 1)).map((c) => `<button class="chip" data-twin="${esc(c.id)}" aria-pressed="${c === card}">${esc(c.set.name)} · ${c.set.date.slice(0, 4)}</button>`).join('')}</div></div>` : ''}
    ${ask ? others : ''}${ask && s.clues && s.cand && s.cand[0] === card.id ? scoreHtml(s.clues, card.twins) : ''}${variantField(card, f.v)}
    ${ask ? fields(f) : `<details class="score form"><summary><span>Condizione, lingua e copie</span><strong id="brief"></strong></summary>${fields(f)}</details>`}
    <div class="stack"><button class="btn" id="add">${icon('plus')}${have && !ask ? 'Aggiungi un’altra copia' : 'Aggiungi alla collezione'}</button>
    ${have || ask ? '' : `<button class="btn alt" id="wish">${icon('heart')}${wish.has(card.id) ? 'Togli dai desideri' : 'Aggiungi ai desideri'}</button>`}</div>
    <div id="st"></div><a class="btn alt" id="cm" target="_blank" rel="noopener">${icon('shop')}Vedi le offerte su Cardmarket</a>
    <div id="about"></div>${ask ? '' : others}
    <div class="stack"><button class="btn alt" data-act="search">${icon('find')}Cerca un'altra carta</button>${s && s.live ? `<button class="btn" data-act="close">${icon('camera')}Inquadra la prossima</button>` : ''}${s && s.id ? `<button class="btn warn" data-act="discard" data-id="${esc(s.id)}">${icon('trash')}Elimina la foto</button>` : ''}</div>`);
  here = () => addSheet(card, { alts, scan: s, back }); goBack = back;
  tell(card, token);
  const brief = () => { const b = sheet.querySelector('#brief'); if (b) b.textContent = `${sheet.querySelector('#cond').value} · ${sheet.querySelector('#lang').value} · ${f.qty}`; };
  ctxScan = s;
  let repaint = () => {};
  const link = () => { sheet.querySelector('#cm').href = cat.cardmarketUrl(card, cat.variantOf(card, f.v), sheet.querySelector('#lang').value); };
  bindForm(f, () => { link(); repaint(); }, brief);
  sheet.querySelector('#lang').onchange = () => { link(); brief(); };
  sheet.querySelector('#cond').onchange = brief;
  link(); brief();
  repaint = () => livePrice(card, () => f.v, token);
  // Hai indicato un'altra carta: se è inquadrata, vale anche per la fotocamera.
  const swap = (c, l) => { if (s && s.live) { looked = { card: c, at: Date.now() }; scan.choose(c); s.make = (x) => (scan.current() === c ? scan.photo(x, true) : null); } addSheet(c, { alts: l, scan: s, back }); };
  repaint();
  sheet.querySelectorAll('[data-act=alt]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); swap(cat.byId.get(b.dataset.id), [card, ...alts].filter((c) => c.id !== b.dataset.id)); }; });
  sheet.querySelectorAll('[data-twin]').forEach((b) => { b.onclick = () => swap(cat.byId.get(b.dataset.twin), alts); });
  sheet.querySelector('#add').onclick = async (e) => {
    e.target.disabled = true;
    readForm(f);
    if (!s) { localStorage.setItem('cond', DEF.cond = f.cond); localStorage.setItem('lang', DEF.lang = f.lang); }
    if (s && s.id) f.photo = s.id;
    if (s) { f.seen = true; if (s.clues && s.cand && s.cand[0] === card.id) f.clues = s.clues; }
    try {
      const had = new Set(items.keys()), it = await addItem(card, f);
      if (s) { justAdded(it.id); log(it.id); }
      if (s && s.live) { looked = { card, at: Date.now() }; lastAdd = { id: it.id, created: !had.has(it.id), n: f.qty }; pick = { card, item: it.id }; }
      const first = s && s.cand && cat.byId.get(s.cand[0]);
      if (first && s.clues && !card.twins && !first.twins) trust.learn(s.id || uid(), s.clues, first === card);
      if (s && s.id) { learnPhoto(card.id, s.id); await inbox.take(s.id); }
      if (s && s.make) { sound.play('add'); const c = await s.make(card); if (c) await keepPhoto(it.id, c, false); }
    } catch (err) { e.target.disabled = false; return toast('Salvataggio non riuscito: memoria piena?'); }
    if (s && s.id) nextScan(s.quick ? 'quick' : ''); else if (back) back(); else closeSheet();
    if (s && s.live && pick) { scan.say('Aggiunta'); panel('added', pick.card, []); tray(); }
    toast(`${card.name} aggiunta`);
    if (tab !== 'scan') render(true);
  };
  const w = sheet.querySelector('#wish');
  if (w) w.onclick = async () => {
    if (wish.has(card.id)) { wish.delete(card.id); await store.del('wish', card.id); } else { const o = { cid: card.id }; wish.set(card.id, o); await store.put('wish', o); }
    if (s && s.live) paintSeen(card); w.innerHTML = `${icon('heart')}${wish.has(card.id) ? 'Togli dai desideri' : 'Aggiungi ai desideri'}`; toast(wish.has(card.id) ? 'Aggiunta ai desideri' : 'Tolta dai desideri'); if (tab !== 'scan') render(true);
  };
}

// Classi, testo, Pokémon, illustratore ed espansione: dati dell'app subito, il resto dalla rete.
function tell(card, token) {
  dati.load().then(() => {
    const box = token === sheetToken && sheet.querySelector('#about');
    if (!box) return;
    sheet.querySelector('#tags').innerHTML = scheda.tags(card);
    box.innerHTML = scheda.about(card, owned(), thumb);
    scheda.complete(box, card);
  }).catch(() => {});
}

function itemSheet(id) {
  const r = info(items.get(id));
  const f = { ...r.it, v: r.v.key };
  const token = openSheet(`${head('In collezione')}${top(r.card, '…')}<div id="tags">${scheda.tags(r.card)}</div>${r.it.photo && media.on() ? `<div class="seg" role="group" aria-label="Immagine"><button data-act="cata" data-id="${esc(id)}" aria-pressed="true">${icon('book')}Catalogo</button><button data-act="mine" data-id="${esc(id)}" aria-pressed="false">${icon('camera')}La mia carta</button></div>` : ''}${r.it.seen === false ? `<div class="twin"><b>È davvero lei?</b><p>L’ho aggiunta da sola. La tua risposta mi insegna quanto fidarmi.</p><div class="wrap"><button class="chip" data-act="right" data-id="${esc(id)}">${icon('check')}Sì, è lei</button><button class="chip" data-act="fix" data-id="${esc(id)}">${icon('edit')}No, correggi</button></div></div>` : ''}${scoreHtml(r.it.clues, r.card.twins)}<div id="st"></div><section class="chart" id="chart"></section>
    ${f.flaw && f.photo ? `<p class="check">La tua foto è ${f.flaw === 'blur' ? 'sfocata' : 'rovinata da un riflesso'}: puoi rifarla qui sotto.</p>` : ''}${f.chk ? '<p class="check">Controlla la versione: normale e reverse hanno lo stesso numero ma prezzi diversi.</p>' : ''}
    ${variantField(r.card, f.v)}${fields(f)}<div class="two"><div class="field"><label for="manual">Il tuo prezzo (€)</label><input id="manual" inputmode="decimal" placeholder="usa Cardmarket" value="${f.manual != null ? String(f.manual).replace('.', ',') : ''}"></div>
    <div class="field"><label for="note">Nota</label><input id="note" maxlength="200" placeholder="es. scatola 2" value="${esc(f.note || '')}"></div></div>
    <div class="stack"><button class="btn" id="save">${icon('check')}Salva</button><button class="btn alt" data-act="shoot" data-id="${esc(id)}">${icon('camera')}${r.it.photo ? 'Rifai la foto' : 'Aggiungi la tua foto'}</button><a class="btn alt" id="cm" target="_blank" rel="noopener">${icon('shop')}Vedi le offerte su Cardmarket</a><button class="btn warn" id="del">${icon('trash')}Rimuovi dalla collezione</button></div><div id="about"></div>`);
  if (!media.on()) showMine(id);
  here = () => itemSheet(id);
  tell(r.card, token);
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
  if (s) s.quick = sheetKind === 'quick';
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

/* ---------- sincronizzazione ---------- */
const when = (t) => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
function syncHtml() {
  const c = sync.config(), s = sync.state, h = `<h2>${icon('cloud')}Consulta dal PC</h2>`;
  if (!c) return `${h}<p class="mute">La collezione resta solo su questo iPhone. Se vuoi, l’app può tenerne una copia aggiornata in un tuo repository GitHub: dal computer la sfogli aprendo questo stesso indirizzo.</p><button class="btn alt" data-act="link">${icon('link')}Collega un repository</button>`;
  return `${h}<p><b>${esc(c.repo)}</b> <small class="mute">${c.private ? 'privato' : 'pubblico: lo vedono tutti'}</small></p>
    <p class="${s.error ? 'down' : 'mute'}" role="status">${esc(s.error || s.text || (c.last ? `Aggiornato il ${when(c.last)}` : 'Non ancora inviato'))}</p>
    ${s.other ? `<button class="btn alt" data-act="other">${icon('ask')}Scegli quale collezione tenere</button>` : ''}
    <button class="btn alt" data-act="sync" ${s.busy ? 'disabled' : ''}>${icon('refresh')}${s.busy ? 'Invio in corso…' : 'Sincronizza ora'}</button>
    <label class="switch"><span>Invia anche le foto</span><input type="checkbox" id="syncph" ${c.photos ? 'checked' : ''}></label>
    <button class="btn alt" data-act="link">${icon('edit')}Cambia repository</button><button class="btn warn" data-act="unlink">Scollega</button>`;
}
function paintSync() {
  const e = view.querySelector('#sync');
  if (e) { e.innerHTML = syncHtml(); bindSync(); }
}
function bindSync() { const c = view.querySelector('#syncph'); if (c) c.onchange = () => { sync.setPhotos(c.checked); paintSync(); if (!c.checked) toast('Le foto già inviate restano nel repository'); }; }
function linkSheet() {
  const c = sync.config() || { repo: '', token: '', photos: true };
  openSheet(`${head('Collega un repository')}<p class="mute" style="margin-bottom:12px">Serve un account GitHub, gratuito. Si fa una volta sola.</p>
    <ol class="guide"><li><b>Crea il repository</b><p>Lascialo <b>privato</b> e tocca «Create repository». Se ne hai già uno, salta questo passo.</p><a class="btn alt" href="${newRepoUrl}" target="_blank" rel="noopener">${icon('plus')}Nuovo repository</a></li>
    <li><b>Crea il token</b><p>È la chiave che permette a Godpack di scriverci. In «Repository access» scegli <b>Only select repositories</b> e il repository appena creato, poi «Generate token» e copialo.</p><a class="btn alt" href="${newTokenUrl(true)}" target="_blank" rel="noopener">${icon('link')}Nuovo token</a></li>
    <li><b>Incolla qui</b><div class="field"><label for="srepo">Repository</label><input id="srepo" placeholder="nome/godpack-collezione" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(c.repo)}"></div>
    <div class="field"><label for="stok">Token</label><input id="stok" type="password" placeholder="github_pat_…" autocomplete="off" value="${esc(c.token)}"></div>
    <label class="switch"><span>Invia anche le foto delle mie carte</span><input type="checkbox" id="sph" ${c.photos ? 'checked' : ''}></label></li></ol>
    <p class="mute">Il token resta su questo telefono e viene usato solo con GitHub.</p><p class="down" id="serr" role="alert"></p><div class="stack"><button class="btn" id="sgo">${icon('check')}Collega</button></div>`);
  const go = sheet.querySelector('#sgo'), err = sheet.querySelector('#serr');
  go.onclick = async () => {
    const repo = parseRepo(sheet.querySelector('#srepo').value), token = sheet.querySelector('#stok').value.trim(), ph = sheet.querySelector('#sph').checked, t = sheetToken;
    err.textContent = repo ? token ? '' : 'Manca il token.' : 'Scrivi il repository come nome/repository.';
    if (err.textContent) return;
    go.disabled = true; go.textContent = 'Controllo…';
    try { const r = await sync.connect(repo, token, ph); if (t === sheetToken) confirmLink(r); } catch (e) { if (t !== sheetToken) return; err.textContent = e.message; go.disabled = false; go.textContent = 'Riprova'; }
  };
}
// Ultimo passo: dice chi potrà vedere la collezione e non sovrascrive mai nulla senza chiedere.
function confirmLink({ cfg, remote }) {
  const other = remote && remote.device !== sync.device() && remote.items.length, n = (l) => plural(l.reduce((t, i) => t + i.qty, 0), 'carta', 'carte');
  if (!cfg.private) {
    openSheet(`${head('Attenzione: è pubblico')}<p><b>${esc(cfg.repo)}</b> è un repository pubblico: chiunque potrà vedere la tua collezione${cfg.photos ? ' e le tue foto' : ''}, anche in futuro, perché GitHub conserva le versioni passate.</p><div class="stack"><button class="btn" id="back">Scelgo un repository privato</button><button class="btn warn" id="pub">Va bene, resta pubblico</button></div>`);
    sheet.querySelector('#back').onclick = linkSheet;
    sheet.querySelector('#pub').onclick = () => confirmLink({ cfg: { ...cfg, private: true, open: true }, remote });
    return;
  }
  if (cfg.open) { cfg = { ...cfg, private: false }; delete cfg.open; }
  if (!other) { start(false); return; }
  openSheet(`${head('Quale collezione tengo?')}<p>Nel repository ce n’è già una: <b>${n(remote.items)}</b>, salvata il ${when(remote.saved)}. Su questo iPhone ne hai <b>${n([...items.values()])}</b>.</p>
    <div class="stack"><button class="btn" id="down">${icon('save')}Scarica quella del repository</button><button class="btn alt" id="over">${icon('load')}Tieni quella dell’iPhone</button><button class="btn alt" data-act="close">Annulla</button></div><p class="mute">Quella che non scegli viene sostituita. Sul repository resta comunque nella cronologia di GitHub; quella dell’iPhone no: se ti serve, prima salvane una copia.</p>`);
  sheet.querySelector('#over').onclick = () => start(true);
  sheet.querySelector('#down').onclick = () => fetchCollection(cfg);
  function start(force) { closeSheet(); tab = 'more'; render(true); sync.accept(cfg, force).then(() => toast('Collezione sincronizzata'), () => {}); view.querySelector('#sync').scrollIntoView({ block: 'center' }); }
}
async function fetchCollection(cfg) {
  const t = openSheet(`${head('Scarico la collezione')}<p id="dl" class="mute">Leggo il repository…</p>`), say = (x) => { if (t === sheetToken) sheet.querySelector('#dl').textContent = x; };
  try {
    const { data, ids, photo } = await sync.download(cfg);
    validate(data);
    let n = 0;
    for (const id of ids) { // prima le foto, poi i dati: se si interrompe la collezione attuale resta intatta
      if (t !== sheetToken) return;
      say(`Scarico le foto: ${++n} di ${ids.length}`);
      const b = await photo(id), im = await createImageBitmap(b), c = document.createElement('canvas');
      c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
      await photos.save(id, c); c.width = 0;
    }
    if (t !== sheetToken) return;
    await applyData(data);
    await loadData(); closeSheet(); render(); toast('Collezione scaricata');
    await sync.accept(cfg, true);
  } catch (e) { say(e.message || 'Download non riuscito, collezione invariata'); }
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
const allData = () => ({ app: 'godpack', version: 2, items: [...items.values()], wish: [...wish.values()], prices: [...pr.prices.values()], days, trust: trust.dump(), refs: art.refsOut() });
let packed = null; // iOS apre il foglio di condivisione solo subito dopo un tocco: prima si prepara, poi si salva
async function backup(withPhotos) {
  const d = allData();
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
  const lines = [['Nome', 'Set', 'Sigla', 'Numero', 'Rarità', 'Versione', 'Condizione', 'Lingua', 'Quantità', 'Prezzo', 'Totale', 'Pagata', 'Media 30 gg Cardmarket', 'Aggiunta', 'Nota']];
  for (const r of rows()) lines.push([r.card.name, r.card.set.name, r.card.set.code, r.card.num, cat.RARITY[r.card.rarity] || r.card.rarity, cat.variantLabel(r.v.key), r.it.cond, r.it.lang, r.it.qty, n(r.price), n(r.price * r.it.qty), n(r.it.buy), n(r.q && r.q.avg30), r.it.added.slice(0, 10), r.it.note]);
  return saveFile(`collezione-${today()}.csv`, 'text/csv', `\ufeff${lines.map((l) => l.map(q).join(';')).join('\r\n')}`);
}
function validate(d) {
  if (d.app !== 'godpack' || !Array.isArray(d.items) || !d.items.every((i) => typeof i.id === 'string' && typeof i.cid === 'string' && typeof i.v === 'string' && typeof i.added === 'string' && COND[i.cond] && LANG[i.lang] && i.qty > 0)) throw new Error('dati non validi');
  for (const p of d.prices || []) if (typeof p.cm !== 'number' || !p.last || !Array.isArray(p.hist)) throw new Error('prezzi non validi');
  for (const s of d.scans || []) if (typeof s.id !== 'string' || !Array.isArray(s.cand)) throw new Error('scansioni non valide');
}
async function applyData(d) {
  await store.replaceAll(d);
  if (d.trust) trust.restore(d.trust);
  if (d.refs && typeof d.refs === 'object') art.refsIn(d.refs);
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
    validate(d);
  } catch (e) { return toast('Questo file non è una copia valida'); }
  const go = async () => {
    toast('Ripristino in corso…');
    try {
      let at = body;
      for (const p of d.photos || []) {
        await store.put('photos', { id: p.id, full: await file.slice(at, at + p.full).arrayBuffer(), thumb: await file.slice(at + p.full, at + p.full + p.thumb).arrayBuffer() });
        at += p.full + p.thumb;
      }
      await applyData(d);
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
  if (b.dataset.tab) { if (tab === b.dataset.tab && tab === 'scan') return; if (tab === 'scan' && b.dataset.tab === 'home' && fresh.size) { ui.q = ''; ui.filter = 'all'; ui.sort = 'added'; } else if (tab === 'home') fresh.clear(); tab = b.dataset.tab; attach = null; openSet = null; limit = 80; render(); return; }
  const id = b.dataset.id;
  ({
    itis: () => confirmScan(id), right: () => rightItem(id), fix: () => fixSheet(id), undopage: undoPage, forget: () => { trust.forget(); render(true); toast('Apprendimento azzerato'); },
    link: linkSheet, unlink: () => { sync.disconnect(); paintSync(); toast('Scollegato: la copia nel repository resta com’è'); }, sync: () => sync.run().catch(() => {}),
    other: () => confirmLink({ cfg: { ...sync.config(), private: true, open: !sync.config().private || undefined }, remote: sync.state.other }),
    reload, close: closeSheet, media: mediaSheet, mediaon: () => setMedia(true), mediaoff: () => setMedia(false), search: searchSheet, item: () => itemSheet(id), card: () => {
      if (fixing) return fixItem(fixing, cat.byId.get(id));
      // Dalla ricerca mentre scansioni: la carta scelta resta pronta da aggiungere con la sua foto.
      if (tab === 'scan' && !ctxScan && view.querySelector('video')?.srcObject) { closeSheet(); pickNow(cat.byId.get(id)); } else addSheet(cat.byId.get(id), { scan: ctxScan });
    },
    pick: () => pickNow(cat.byId.get(id)), undo: undoAdd, wrong: wrongNow, vers: () => setVersion(id), onemore: oneMore, check: doCheck,
    remove: () => { opened = null; removeItem(id); }, mine: () => showMine(id), cata: () => showMine(id, false),
    inbox: inboxSheet, scan: () => scanSheet(id), quick: quickStart, versions: versionSheet, flaws: flawSheet, pile: pileSheet, keepit: keepIt, wishit: wishIt, openset: () => { closeSheet(); tab = 'sets'; ui.sets = 'sets'; openSet = cat.sets.find((s) => s.id === id); ui.missing = 'all'; render(); },
    discard: async () => { const k = sheetKind; await inbox.discard(id); nextScan(k); toast('Foto eliminata'); },
    shoot: () => { sound.wake(); attach = id; closeSheet(); tab = 'scan'; render(); }, zoom: () => zoom(id), unzoom: () => b.remove(),
    grid: () => { ui.grid = !ui.grid; localStorage.setItem('grid', ui.grid ? '1' : '0'); render(true); },
    filter: () => { ui.filter = id; limit = 80; render(true); }, morerows: () => { limit += 80; render(true); },
    set: () => { openSet = cat.sets.find((s) => s.id === id); ui.missing = 'all'; render(); }, sets: () => { openSet = null; render(); },
    missing: () => { ui.missing = id; limit = 80; render(true); }, setsby: () => { ui.sets = id; openSet = null; render(); }, kind: () => { closeSheet(); if (!cl.ready()) return; attach = null; if (tab !== 'sets') { tab = 'sets'; ui.sets = 'kinds'; } openSet = kindSet(id); ui.missing = 'all'; limit = 80; render(); }, look: () => { const from = here; addSheet(cat.byId.get(id), { back: from }); }, back: () => goBack && goBack(), full: () => pick && lookup(pick.card), refresh: () => updatePrices(true), backup: () => backup(true), backupdata: () => backup(false), csv,
  }[b.dataset.act] || (() => {}))();
});
shade.onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
addEventListener('resize', () => { scan.layout(); multi.layout(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (tab === 'scan' && !many) scan.stop(); } else { if (tab === 'scan' && !many) { scanView(); if (!sheet.hidden) scan.pause(true); } updatePrices(); sync.later(3000); inbox.run().catch(() => {}); }
});
/* ---------- aggiornamenti dell'app ---------- */
let updated = false; // una versione nuova è già scaricata: basta ricaricare
const reload = () => location.reload();
const born = Date.now();
let asked = false; // hai chiesto tu l'aggiornamento: appena è pronto si applica da solo
async function watchUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const before = navigator.serviceWorker.controller; // alla prima apertura non c'è nulla da sostituire
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!before || updated) return;
    updated = true;
    // Appena aperta l'app, o se l'hai chiesto tu, passa subito alla versione nuova; se stai lavorando te lo propone.
    if (asked || (Date.now() - born < 20000 && tab === 'home' && sheet.hidden && !ui.q)) reload(); else if (tab === 'more') render(true); else toast('Nuova versione pronta', reload, null, 'Aggiorna');
  });
  try { const r = await navigator.serviceWorker.register('sw.js'); r.update().catch(() => {}); } catch (e) { /* offline: resta la versione salvata */ }
}
async function checkUpdate() { // silenzioso, quando apri Altro
  const e = view.querySelector('#fresh');
  if (!navigator.onLine) { e.textContent = 'Sei offline.'; return; }
  try { const v = await newest(); if (e.isConnected) e.innerHTML = v === VERSION && !updated ? 'È la più recente.' : `<b class="up">È uscita la ${esc(v)}: tocca il pulsante.</b>`; } catch (x) { /* si vedrà la prossima volta */ }
}
async function doCheck() {
  if (updated) return reload();
  if (!navigator.onLine) return toast('Sei offline: riprova con la connessione');
  const bs = document.querySelectorAll('[data-act=check]'), tell = (t) => { const e = view.querySelector('#fresh'); if (e) e.textContent = t; toast(t); };
  bs.forEach((b) => { b.disabled = true; b.classList.add('spin'); });
  try {
    const v = await newest();
    if (v === VERSION) { tell(`Hai già l’ultima versione, la ${VERSION}`); return; }
    asked = true;
    tell(`Scarico la versione ${v}…`);
    const r = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration();
    if (r) await r.update().catch(() => {});
    // Se in 25 secondi non si è sostituita da sola, butta la copia salvata dell'app e la riscarica. La collezione sta altrove e non si tocca.
    for (let n = 0; n < 25 && !updated; n++) await new Promise((ok) => setTimeout(ok, 1000));
    if (updated) return;
    if (r) await r.unregister();
    for (const k of await caches.keys()) if (/^godpack-\d/.test(k)) await caches.delete(k);
    reload();
  } catch (e) { asked = false; tell('Controllo non riuscito: riprova fra poco'); } finally { bs.forEach((b) => { b.disabled = false; b.classList.remove('spin'); }); }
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
  // Dal computer lo stesso indirizzo apre il sito di consultazione; «Apri l'app» dal sito aggiunge ?app.
  if (new URLSearchParams(location.search).has('app')) sessionStorage.setItem('app', '1');
  else if (PC && !sessionStorage.getItem('app') && matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)').matches) { location.replace('pc/'); return; }
  try {
    await Promise.all([cat.load(), store.open()]);
    await loadData();
    inbox.listen(inboxChanged);
    dati.load().then(() => { if (tab === 'home' && items.size && document.activeElement.tagName !== 'INPUT' || tab === 'sets') render(true); }).catch(() => {});
    tidyPhotos().catch(() => {});
    render();
    if (!media.asked()) mediaSheet();
    sync.setup(async () => ({ data: allData(), photos: [...items.values()].map((i) => i.photo).filter(Boolean) }), paintSync);
    updatePrices();
    sync.later(4000);
    inbox.run().catch(() => {});
  } catch (e) {
    view.innerHTML = '<p class="loading">Non riesco ad aprire il raccoglitore. Controlla la connessione, esci dalla navigazione privata e riapri.</p>';
  }
  watchUpdates();
})();
