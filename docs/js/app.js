import * as cat from './catalog.js';
import * as store from './store.js';
import * as pr from './prices.js';
import * as scan from './scan.js';
import * as photos from './photos.js';
import * as inbox from './inbox.js';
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
let toastT;
function toast(t) {
  const el = document.getElementById('toast');
  el.textContent = t; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600);
}
// La tua foto, se c'è, prende il posto di quella del catalogo.
const thumb = (c, q = 'low', extra = '', photo = '') => (photo ? `<span class="thumb">${extra}<img data-photo="${esc(photo)}" ${q === 'high' ? 'data-full="1"' : ''} alt=""></span>` : `<span class="thumb">${extra}${esc(c.num)}<img loading="lazy" crossorigin="anonymous" alt="" data-en="${c.it ? cat.image(c, q, 'en') : ''}" src="${cat.image(c, q)}"></span>`);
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
  const same = !f.photo && [...items.values()].find((i) => i.cid === card.id && i.v === f.v && i.cond === f.cond && i.lang === f.lang && i.buy === f.buy && i.manual == null && !i.note && !i.photo);
  const it = same ? { ...same, qty: same.qty + f.qty } : { id: uid(), cid: card.id, added: new Date().toISOString(), note: '', manual: null, ...f };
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
  if (tab !== 'scan') scan.stop();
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
const itemRow = (r) => `<button class="item" data-act="item" data-id="${esc(r.it.id)}">${thumb(r.card, 'low', '', r.it.photo)}<span class="mid"><b>${esc(r.card.name)}</b>
  <small>${esc(r.card.set.name)} · ${esc(cat.printed(r.card))}</small><small>${r.it.chk ? '<em>Versione?</em> ' : ''}${esc(cat.variantLabel(r.v.key))} · ${r.it.cond} · ${r.it.lang}</small></span>
  <span class="end">${r.price ? eur(r.price) : '<span class="mute">n.d.</span>'}${r.it.manual != null ? '<small>tuo prezzo</small>' : change(r.q)}${r.it.qty > 1 ? ` <span class="qty">×${r.it.qty}</span>` : ''}</span></button>`;
const cell = (c, own, foot, act = 'card', photo = '') => `<button class="cell ${own ? '' : 'miss'}" data-act="${act}" data-id="${esc(c.id)}">${thumb(c, 'low', own > 1 ? `<i class="badge">${own}</i>` : '', photo)}<span>${esc(c.name)}</span><span class="mute">${foot}</span></button>`;

function listHtml() {
  if (ui.filter === 'wish') {
    const cs = [...wish.keys()].map((id) => cat.byId.get(id)).filter(Boolean);
    return cs.length ? `<div class="grid">${cs.map((c) => { const q = pr.quote(c, c.variants[0]); return cell(c, 1, q ? eur(q.value) : 'n.d.'); }).join('')}</div>`
      : '<div class="empty"><h2>Nessun desiderio</h2><p>Apri una carta che ti manca dalla scheda Set e tocca «Aggiungi ai desideri».</p></div>';
  }
  const rs = filtered();
  if (!rs.length) return '<div class="empty"><p>Nessuna carta corrisponde.</p></div>';
  const cut = rs.slice(0, limit);
  return (ui.grid ? `<div class="grid">${cut.map((r) => cell(r.card, r.it.qty, r.price ? eur(r.price) : 'n.d.', 'item', r.it.photo).replace(`data-id="${esc(r.card.id)}"`, `data-id="${esc(r.it.id)}"`)).join('')}</div>`
    : `<div class="list">${cut.map(itemRow).join('')}</div>`)
    + (rs.length > limit ? `<div class="empty"><button class="btn alt" data-act="morerows">Mostra altre ${Math.min(80, rs.length - limit)}</button></div>` : '');
}
function home() {
  if (!items.size && !wish.size) {
    view.innerHTML = `${hero(totals([]))}<div id="todo">${todoHtml()}</div><div class="empty"><h2>Il raccoglitore è vuoto</h2><p>Inquadra la prima carta: la fotografo da sola e la cerco tra ${cat.cards.length.toLocaleString('it-IT')} carte.</p><button class="btn" data-tab="scan">Scansiona una carta</button><button class="btn alt" data-act="search">Cerca per nome</button></div>`;
    return;
  }
  view.innerHTML = `${hero(totals(rows()))}<div id="todo">${todoHtml()}</div><div class="tools"><div class="row"><input class="search" id="q" type="search" placeholder="Cerca nella collezione" aria-label="Cerca nella collezione" value="${esc(ui.q)}" autocomplete="off">
    <button class="chip" style="min-height:42px" data-act="grid">${ui.grid ? 'Elenco' : 'Griglia'}</button></div>
    <div class="chips">${Object.entries(FILTERS).map(([k, v]) => `<button class="chip" data-act="filter" data-id="${k}" aria-pressed="${ui.filter === k}">${v}</button>`).join('')}</div>
    ${ui.filter === 'wish' ? '' : `<div class="row" style="margin-top:8px"><select id="sort" aria-label="Ordina">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`}</div>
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
  view.innerHTML = `<div class="title"><h1>Set</h1></div><div class="tools"><input class="search" type="search" placeholder="Nome o sigla del set" aria-label="Cerca un set" value="${esc(ui.setQ)}" autocomplete="off"></div><div class="list">${html()}</div>`;
  view.querySelector('input').oninput = (e) => { ui.setQ = e.target.value; view.querySelector('.list').innerHTML = html(); };
}
function oneSet() {
  const mine = new Map([...items.values()].filter((i) => i.photo).map((i) => [i.cid, i.photo]));
  const s = openSet, own = owned(), n = s.cards.filter((c) => own.has(c.id)).length;
  const list = s.cards.filter((c) => ui.missing === 'all' || (ui.missing === 'own') === own.has(c.id));
  view.innerHTML = `<div class="title" style="padding-bottom:0"><button class="back" data-act="sets">‹ Set</button></div>
    <div style="padding:0 16px"><h1 style="font-size:24px">${esc(s.name)}</h1><p class="mute">${n} di ${s.cards.length} carte · ${n && n / s.cards.length < 0.01 ? 'meno dell’1' : Math.floor((n / s.cards.length) * 100)}%</p><div class="bar"><i style="width:${(n / s.cards.length) * 100}%"></i></div></div>
    <div class="chips" style="margin:12px 0 0">${[['all', 'Tutte'], ['miss', 'Mancanti'], ['own', 'Possedute']].map(([k, l]) => `<button class="chip" data-act="missing" data-id="${k}" aria-pressed="${ui.missing === k}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="grid">${list.map((c) => cell(c, own.get(c.id) || 0, esc(cat.printed(c)), 'card', mine.get(c.id))).join('')}</div>` : `<div class="empty"><p>${ui.missing === 'own' ? 'Non hai ancora carte di questo set.' : 'Set completo!'}</p></div>`}`;
}

let attach = null, noteT; // attach: carta già in collezione a cui stai facendo la foto
const recent = []; // aggiunte in questa sessione
function scanView() {
  view.innerHTML = '';
  scan.start(view, {
    ready: () => { tray(); if (attach) note('Fotografa la carta: la foto verrà aggiunta a quella in collezione'); },
    manual: () => searchSheet(), tray: inboxSheet,
    better: (card) => { if (lastShot) inbox.improve(lastShot, card).catch(() => {}); },
    shot: async (card, { dup } = {}) => {
      const id = uid();
      try {
        if (attach) {
          const it = items.get(attach), old = it.photo;
          attach = null;
          await photos.save(id, card);
          const up = { ...it, photo: id };
          await store.put('items', up); items.set(up.id, up);
          await photos.remove(old);
          tab = 'home'; render(); itemSheet(up.id);
          return toast('Foto salvata');
        }
        lastShot = id;
        await inbox.push(id, card, { dup, hold: 1500 });
      } catch (e) { toast('Foto non salvata: memoria dell’iPhone piena?'); }
    },
  });
}
let lastShot = null;
function tray() {
  const b = view.querySelector('.tray');
  if (!b) return;
  const all = [...inbox.scans.values()], lastItem = recent.map((id) => items.get(id)).find(Boolean), ask = inbox.toConfirm().length, w = inbox.waiting();
  const ph = all.length ? all[all.length - 1].id : lastItem && lastItem.photo;
  b.innerHTML = `${ph ? `<img data-photo="${esc(ph)}" alt="">` : ''}${ask ? `<i class="badge ask">${ask}</i>` : w ? '<i class="badge spin"></i>' : ''}`;
  b.setAttribute('aria-label', `Carte scansionate: ${ask} da confermare, ${w} in analisi`);
}
function note(html, act = '') {
  const n = view.querySelector('.note');
  if (!n) return;
  n.innerHTML = `<button ${act}>${html}</button>`;
  clearTimeout(noteT);
  noteT = setTimeout(() => { n.textContent = ''; }, 4500);
}
// Riconosciuta con certezza: entra subito in collezione con la tua foto.
async function autoAdd(s, card) {
  const it = await addItem(card, { v: card.variants[0].key, cond: DEF.cond, lang: DEF.lang, qty: 1, buy: null, photo: s.id, chk: card.variants.length > 1 });
  await inbox.take(s.id);
  recent.unshift(it.id);
  const say = () => { const r = info(items.get(it.id) || it); note(`✓ ${esc(card.name)}${r.price ? ` · ${eur(r.price)}` : ''}`, `data-act="item" data-id="${it.id}"`); };
  say(); tray();
  if (navigator.onLine && pr.stale(card, card.variants[0])) pr.fetchCard(card).then(async () => { say(); await snapshot(); if (sheetKind === 'inbox') inboxSheet(true); }, () => {});
}
function inboxChanged() {
  tray();
  if (sheetKind === 'inbox') inboxSheet(true);
  const b = view.querySelector('#todo');
  if (b) b.innerHTML = todoHtml();
}
const todoHtml = () => { const n = inbox.toConfirm().length, w = inbox.waiting(); return n || w ? `<button class="todo" data-act="inbox"><b>${n ? plural(n, 'carta da confermare', 'carte da confermare') : plural(w, 'carta in analisi', 'carte in analisi')}</b><span>Apri ›</span></button>` : ''; };
const scanRow = (s, title, sub) => `<button class="item" data-act="scan" data-id="${esc(s.id)}"><span class="thumb"><img data-photo="${esc(s.id)}" alt=""></span><span class="mid"><b>${title}</b><small>${sub}</small></span><span class="end mute">›</span></button>`;
function inboxSheet(keep) {
  const y = keep === true ? sheet.scrollTop : 0, ask = inbox.toConfirm(), wait = [...inbox.scans.values()].filter((s) => s.state === 'wait'), done = recent.map((id) => items.get(id)).filter(Boolean).map(info).filter(Boolean);
  const sec = (h, l) => (l.length ? `<h3 class="sec">${h}</h3><div class="list bleed">${l.join('')}</div>` : '');
  openSheet(`${head('Carte scansionate')}
    ${sec('Da confermare', ask.map((s) => { const c = cat.byId.get(s.cand[0]); return c ? scanRow(s, `${esc(c.name)}?`, `${esc(c.set.name)} · ${esc(cat.printed(c))}`) : scanRow(s, 'Non riconosciuta', 'Tocca per cercarla a mano'); }))}
    ${sec('In analisi', wait.map((s) => `<div class="item"><span class="thumb"><img data-photo="${esc(s.id)}" alt=""></span><span class="mid"><b>${inbox.current === s.id ? 'Leggo la carta…' : 'In coda'}</b><small>La foto è già salvata</small></span></div>`))}
    ${sec('Aggiunte adesso', done.map(itemRow))}
    ${ask.length + wait.length + done.length ? '' : '<div class="empty"><p>Le carte che fotografi compaiono qui.</p></div>'}`, 'inbox');
  sheet.scrollTop = y;
}
function scanSheet(id) {
  const s = inbox.scans.get(id);
  if (!s) return inboxSheet();
  const cs = s.cand.map((c) => cat.byId.get(c)).filter(Boolean);
  if (cs.length) return addSheet(cs[0], { alts: cs.slice(1), scan: s });
  openSheet(`${head('Non riconosciuta')}<button class="big" data-act="zoom" data-id="${esc(id)}"><img data-photo="${esc(id)}" data-full="1" alt="La tua foto"></button>
    <div class="stack"><button class="btn" data-act="search">Cercala a mano</button><button class="btn warn" data-act="discard" data-id="${esc(id)}">Elimina la foto</button></div>`);
  ctxScan = s;
}
const nextScan = () => (inbox.toConfirm().length ? inboxSheet() : closeSheet());

function value() {
  const rs = rows(), t = totals(rs);
  if (!rs.length) { view.innerHTML = `${hero(t)}<div class="empty"><h2>Ancora nessun valore</h2><p>Aggiungi una carta e qui vedrai l'andamento.</p></div>`; return; }
  const gain = t.costed - t.cost, top = [...rs].sort((a, b) => b.price - a.price).slice(0, 5).filter((r) => r.price);
  const mov = rs.filter((r) => r.it.manual == null && r.q && r.q.avg30 && r.q.trend >= 0.5).map((r) => ({ r, p: r.q.trend / r.q.avg30 - 1 })).filter((m) => Math.abs(m.p) >= 0.005).sort((a, b) => Math.abs(b.p) - Math.abs(a.p)).slice(0, 5).map((m) => m.r);
  const sec = (h, l) => (l.length ? `<section class="pane flush"><h2>${h}</h2>${l.map(itemRow).join('')}</section>` : '');
  view.innerHTML = `${hero(t)}<section class="pane"><h2>Andamento</h2><div class="chart" id="chart"></div></section>
    ${t.cost ? `<section class="pane"><h2>Guadagno potenziale</h2><p><b class="${gain >= 0 ? 'up' : 'down'}">${gain >= 0 ? '▲' : '▼'} ${eur(Math.abs(gain))}</b> su ${eur(t.cost)} spesi</p><p class="mute">Conta solo le carte con un prezzo d'acquisto e un valore attuale.</p></section>` : ''}
    ${sec('Si muovono di più', mov)}${sec('Le più preziose', top)}
    <section class="pane"><button class="btn alt" data-act="refresh" style="margin:0">Aggiorna i prezzi ora</button><p class="mute">${t.unpriced ? `${plural(t.unpriced, 'carta senza prezzo', 'carte senza prezzo')}. ` : ''}Il prezzo è la tendenza Cardmarket: mescola tutte le lingue e le condizioni. Per una carta italiana di pregio controlla le offerte e imposta il tuo prezzo.</p></section>`;
  lineChart(view.querySelector('#chart'), days.map((d) => ({ d: d.d, v: d.v })), eur, 'Valore della collezione');
}

function more() {
  const own = items.size;
  view.innerHTML = `<div class="title"><h1>Altro</h1></div>
    <section class="pane"><h2>Copia di sicurezza</h2><p class="mute">Collezione e foto vivono solo su questo iPhone. Salva una copia ogni tanto in File o iCloud.</p>
      <button class="btn" data-act="backup" ${own || wish.size ? '' : 'disabled'}>Salva una copia con le foto</button><button class="btn alt" data-act="backupdata" ${own || wish.size ? '' : 'disabled'}>Salva solo i dati (file piccolo)</button><label class="btn alt">Ripristina una copia<input type="file" hidden id="restore"></label></section>
    <section class="pane"><h2>Inventario</h2><p class="mute">Esporta l'elenco per Excel o Numbers.</p><button class="btn alt" data-act="csv" ${own ? '' : 'disabled'}>Esporta CSV</button></section>
    <section class="pane"><h2>Prezzi</h2><p class="mute">Guida prezzi giornaliera di Cardmarket, letta tramite TCGdex. Si aggiorna da sola quando apri l'app.</p><button class="btn alt" data-act="refresh">Aggiorna i prezzi ora</button></section>
    <section class="pane"><h2>Informazioni</h2><p class="mute">Catalogo di ${cat.cards.length.toLocaleString('it-IT')} carte da TCGdex. Il riconoscimento avviene sul telefono: le foto non vengono inviate. App personale non affiliata a Nintendo, The Pokémon Company o Cardmarket. Nomi, marchi e immagini delle carte sono dei rispettivi titolari.</p><p><a class="back" href="LICENZE-TERZE-PARTI.txt" target="_blank" rel="noopener">Licenze del software incluso</a></p></section>`;
  view.querySelector('#restore').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
}

/* ---------- pannelli ---------- */
let sheetToken = 0;
let sheetKind = '', ctxScan = null; // ctxScan: foto in attesa di un nome
function openSheet(html, kind = '') { sheetToken++; sheetKind = kind; ctxScan = null; scan.pause(true); sheet.innerHTML = html; sheet.hidden = shade.hidden = false; sheet.scrollTop = 0; return sheetToken; }
function closeSheet() { sheetToken++; sheetKind = ''; ctxScan = null; if (tab === 'scan') scan.pause(false); sheet.hidden = shade.hidden = true; sheet.innerHTML = ''; }
const head = (t) => `<div class="shead"><h2>${t}</h2><button class="close" data-act="close" aria-label="Chiudi">×</button></div>`;
const top = (c, p, photo) => `${photo ? `<div class="cmp"><button data-act="zoom" data-id="${esc(photo)}">${thumb(c, 'high', '', photo)}<small>La tua</small></button><div>${thumb(c, 'high')}<small>Catalogo</small></div></div>` : ''}<div class="top">${photo ? '' : thumb(c, 'high')}<div><h3>${esc(c.name)}</h3><p class="mute">${esc(c.set.name)}<br>${esc(cat.printed(c))} · ${esc(cat.RARITY[c.rarity] || c.rarity)}</p><p class="price" id="p">${p}</p><p id="pc"></p></div></div>`;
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
    ${variantField(card, f.v)}${fields(f)}<div id="st"></div>${have ? `<p class="mute">Ne hai già ${have}.</p>` : ''}
    <div class="stack"><button class="btn" id="add">Aggiungi alla collezione</button>
    ${have || s ? '' : `<button class="btn alt" id="wish">${wish.has(card.id) ? 'Togli dai desideri' : 'Aggiungi ai desideri'}</button>`}
    <button class="btn alt" data-act="search">Cerca un'altra carta</button><a class="btn alt" id="cm" target="_blank" rel="noopener">Vedi le offerte su Cardmarket</a>${s ? `<button class="btn warn" data-act="discard" data-id="${esc(s.id)}">Elimina la foto</button>` : ''}</div>`);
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
    if (s) f.photo = s.id;
    try { const it = await addItem(card, f); if (s) { recent.unshift(it.id); await inbox.take(s.id); } } catch (err) { e.target.disabled = false; return toast('Salvataggio non riuscito: memoria piena?'); }
    if (s) nextScan(); else closeSheet();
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
  const token = openSheet(`${head('In collezione')}${top(r.card, '…', r.it.photo)}<div id="st"></div><section class="chart" id="chart"></section>
    ${f.chk ? '<p class="check">Controlla la versione: normale e reverse hanno lo stesso numero ma prezzi diversi.</p>' : ''}
    ${variantField(r.card, f.v)}${fields(f)}<div class="two"><div class="field"><label for="manual">Il tuo prezzo (€)</label><input id="manual" inputmode="decimal" placeholder="usa Cardmarket" value="${f.manual != null ? String(f.manual).replace('.', ',') : ''}"></div>
    <div class="field"><label for="note">Nota</label><input id="note" maxlength="200" placeholder="es. scatola 2" value="${esc(f.note || '')}"></div></div>
    <div class="stack"><button class="btn" id="save">Salva</button><button class="btn alt" data-act="shoot" data-id="${esc(id)}">${r.it.photo ? 'Rifai la foto' : 'Aggiungi la tua foto'}</button><a class="btn alt" id="cm" target="_blank" rel="noopener">Vedi le offerte su Cardmarket</a><button class="btn warn" id="del">Rimuovi dalla collezione</button></div>`);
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

function searchSheet() {
  const s = ctxScan;
  openSheet(`${head('Cerca una carta')}<input class="search" id="sq" type="search" placeholder="Nome e numero, es. Charizard 6/165" aria-label="Cerca una carta" autocomplete="off"><div id="sr" class="list" style="margin:12px -16px 0;min-height:50vh"><div class="empty"><p>Scrivi almeno due lettere o il numero stampato.</p></div></div>`);
  ctxScan = s;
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
  const d = { app: 'godpack', version: 2, items: [...items.values()], wish: [...wish.values()], prices: [...pr.prices.values()], days };
  if (!withPhotos) return saveFile(`godpack-${today()}.json`, 'application/json', JSON.stringify(d));
  openSheet(`${head('Copia con le foto')}<p class="mute" id="bk">Preparo la copia…</p><div class="stack"><button class="btn" id="bks" disabled>Salva il file</button></div>`);
  const token = sheetToken, parts = [];
  d.scans = [...inbox.scans.values()].map(({ ready, fail, ...s }) => s);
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

/* ---------- avvio ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab],[data-act]');
  if (!b || b.disabled) return;
  if (b.dataset.tab) { if (tab === b.dataset.tab && tab === 'scan') return; tab = b.dataset.tab; attach = null; openSet = null; limit = 80; render(); return; }
  const id = b.dataset.id;
  ({
    close: closeSheet, search: searchSheet, item: () => itemSheet(id), card: () => addSheet(cat.byId.get(id), { scan: ctxScan }),
    inbox: inboxSheet, scan: () => scanSheet(id), discard: async () => { await inbox.discard(id); nextScan(); toast('Foto eliminata'); },
    shoot: () => { attach = id; closeSheet(); tab = 'scan'; render(); }, zoom: () => zoom(id), unzoom: () => b.remove(),
    grid: () => { ui.grid = !ui.grid; localStorage.setItem('grid', ui.grid ? '1' : '0'); render(true); },
    filter: () => { ui.filter = id; limit = 80; render(true); }, morerows: () => { limit += 80; render(true); },
    set: () => { openSet = cat.sets.find((s) => s.id === id); ui.missing = 'all'; render(); }, sets: () => { openSet = null; render(); },
    missing: () => { ui.missing = id; render(true); }, refresh: () => updatePrices(true), backup: () => backup(true), backupdata: () => backup(false), csv,
  }[b.dataset.act] || (() => {}))();
});
shade.onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
addEventListener('resize', scan.layout);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (tab === 'scan') scan.stop(); } else { if (tab === 'scan') { scanView(); if (!sheet.hidden) scan.pause(true); } updatePrices(); inbox.run().catch(() => {}); }
});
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
    inbox.listen(inboxChanged, autoAdd);
    render();
    updatePrices();
    inbox.run().catch(() => {});
  } catch (e) {
    view.innerHTML = '<p class="loading">Non riesco ad aprire il raccoglitore. Controlla la connessione, esci dalla navigazione privata e riapri.</p>';
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
