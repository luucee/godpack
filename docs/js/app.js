import * as cat from './catalog.js';
import * as store from './store.js';
import * as pr from './prices.js';
import * as scan from './scan.js';
import { lineChart } from './chart.js';
import { norm, isSure } from './match.js';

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
  const it = same ? { ...same, qty: same.qty + f.qty } : { id: uid(), cid: card.id, added: new Date().toISOString(), note: '', manual: null, ...f };
  await store.put('items', it);
  items.set(it.id, it);
  if (wish.has(card.id)) { wish.delete(card.id); await store.del('wish', card.id); }
  await snapshot();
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

const FILTERS = { all: 'Tutte', dup: 'Doppioni', holo: 'Holo e reverse', rising: 'In salita', wish: 'Desideri' };
const SORTS = { added: 'Aggiunte di recente', value: 'Valore', change: 'Variazione', name: 'Nome', set: 'Set e numero' };
function filtered() {
  const q = norm(ui.q);
  let rs = rows().filter((r) => !q || norm(`${r.card.name} ${r.card.set.name} ${r.card.set.code} ${r.card.num} ${r.it.note}`).includes(q));
  const per = {};
  rs.forEach((r) => { per[r.card.id] = (per[r.card.id] || 0) + r.it.qty; });
  const ch = (r) => (r.q && r.q.avg30 && r.q.trend ? r.q.trend / r.q.avg30 : 1);
  if (ui.filter === 'dup') rs = rs.filter((r) => per[r.card.id] > 1);
  if (ui.filter === 'holo') rs = rs.filter((r) => !r.v.key.startsWith('normal'));
  if (ui.filter === 'rising') rs = rs.filter((r) => ch(r) > 1.005);
  const by = {
    added: (a, b) => (a.it.added < b.it.added ? 1 : -1), value: (a, b) => b.price - a.price, change: (a, b) => ch(b) - ch(a),
    name: (a, b) => a.card.name.localeCompare(b.card.name, 'it'),
    set: (a, b) => (a.card.set === b.card.set ? a.card.set.cards.indexOf(a.card) - b.card.set.cards.indexOf(b.card) : a.card.set.date < b.card.set.date ? 1 : -1),
  };
  return rs.sort(by[ui.sort]);
}
const itemRow = (r) => `<button class="item" data-act="item" data-id="${r.it.id}">${thumb(r.card)}<span class="mid"><b>${esc(r.card.name)}</b>
  <small>${esc(r.card.set.name)} · ${esc(cat.printed(r.card))}</small><small>${esc(cat.variantLabel(r.v.key))} · ${r.it.cond} · ${r.it.lang}</small></span>
  <span class="end">${r.price ? eur(r.price) : '<span class="mute">n.d.</span>'}${r.it.manual != null ? '<small>tuo prezzo</small>' : change(r.q)}${r.it.qty > 1 ? ` <span class="qty">×${r.it.qty}</span>` : ''}</span></button>`;
const cell = (c, own, foot, act = 'card') => `<button class="cell ${own ? '' : 'miss'}" data-act="${act}" data-id="${esc(c.id)}">${thumb(c, 'low', own > 1 ? `<i class="badge">${own}</i>` : '')}<span>${esc(c.name)}</span><span class="mute">${foot}</span></button>`;

function listHtml() {
  if (ui.filter === 'wish') {
    const cs = [...wish.keys()].map((id) => cat.byId.get(id)).filter(Boolean);
    return cs.length ? `<div class="grid">${cs.map((c) => { const q = pr.quote(c, c.variants[0]); return cell(c, 1, q ? eur(q.value) : 'n.d.'); }).join('')}</div>`
      : '<div class="empty"><h2>Nessun desiderio</h2><p>Apri una carta che ti manca dalla scheda Set e tocca «Aggiungi ai desideri».</p></div>';
  }
  const rs = filtered();
  if (!rs.length) return '<div class="empty"><p>Nessuna carta corrisponde.</p></div>';
  const cut = rs.slice(0, limit);
  return (ui.grid ? `<div class="grid">${cut.map((r) => cell(r.card, r.it.qty, r.price ? eur(r.price) : 'n.d.', 'item').replace(`data-id="${esc(r.card.id)}"`, `data-id="${r.it.id}"`)).join('')}</div>`
    : `<div class="list">${cut.map(itemRow).join('')}</div>`)
    + (rs.length > limit ? `<div class="empty"><button class="btn alt" data-act="morerows">Mostra altre ${Math.min(80, rs.length - limit)}</button></div>` : '');
}
function home() {
  if (!items.size && !wish.size) {
    view.innerHTML = `${hero(totals([]))}<div class="empty"><h2>Il raccoglitore è vuoto</h2><p>Inquadra la prima carta: leggo nome e numero e la trovo tra ${cat.cards.length.toLocaleString('it-IT')} carte.</p><button class="btn" data-tab="scan">Scansiona una carta</button><button class="btn alt" data-act="search">Cerca per nome</button></div>`;
    return;
  }
  view.innerHTML = `${hero(totals(rows()))}<div class="tools"><div class="row"><input class="search" id="q" type="search" placeholder="Cerca nella collezione" aria-label="Cerca nella collezione" value="${esc(ui.q)}" autocomplete="off">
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
  const s = openSet, own = owned(), n = s.cards.filter((c) => own.has(c.id)).length;
  const list = s.cards.filter((c) => ui.missing === 'all' || (ui.missing === 'own') === own.has(c.id));
  view.innerHTML = `<div class="title" style="padding-bottom:0"><button class="back" data-act="sets">‹ Set</button></div>
    <div style="padding:0 16px"><h1 style="font-size:24px">${esc(s.name)}</h1><p class="mute">${n} di ${s.cards.length} carte · ${n && n / s.cards.length < 0.01 ? 'meno dell’1' : Math.floor((n / s.cards.length) * 100)}%</p><div class="bar"><i style="width:${(n / s.cards.length) * 100}%"></i></div></div>
    <div class="chips" style="margin:12px 0 0">${[['all', 'Tutte'], ['miss', 'Mancanti'], ['own', 'Possedute']].map(([k, l]) => `<button class="chip" data-act="missing" data-id="${k}" aria-pressed="${ui.missing === k}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="grid">${list.map((c) => cell(c, own.get(c.id) || 0, esc(cat.printed(c)))).join('')}</div>` : `<div class="empty"><p>${ui.missing === 'own' ? 'Non hai ancora carte di questo set.' : 'Set completo!'}</p></div>`}`;
}

function scanView() {
  view.innerHTML = '';
  scan.start(view, ({ result, manual }) => {
    if (manual) return searchSheet();
    if (!result.length) return toast('Carta non riconosciuta: riprova o cercala per nome');
    addSheet(result[0].card, { alts: result.slice(1).map((r) => r.card), sure: isSure(result) });
  });
}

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
    <section class="pane"><h2>Copia di sicurezza</h2><p class="mute">La collezione vive solo su questo iPhone. Salva una copia ogni tanto in File o iCloud.</p>
      <button class="btn" data-act="backup" ${own || wish.size ? '' : 'disabled'}>Salva una copia</button><label class="btn alt">Ripristina una copia<input type="file" accept=".json,application/json" hidden id="restore"></label></section>
    <section class="pane"><h2>Inventario</h2><p class="mute">Esporta l'elenco per Excel o Numbers.</p><button class="btn alt" data-act="csv" ${own ? '' : 'disabled'}>Esporta CSV</button></section>
    <section class="pane"><h2>Prezzi</h2><p class="mute">Guida prezzi giornaliera di Cardmarket, letta tramite TCGdex. Si aggiorna da sola quando apri l'app.</p><button class="btn alt" data-act="refresh">Aggiorna i prezzi ora</button></section>
    <section class="pane"><h2>Informazioni</h2><p class="mute">Catalogo di ${cat.cards.length.toLocaleString('it-IT')} carte da TCGdex. Il riconoscimento avviene sul telefono: le foto non vengono inviate. App personale non affiliata a Nintendo, The Pokémon Company o Cardmarket. Nomi, marchi e immagini delle carte sono dei rispettivi titolari.</p><p><a class="back" href="LICENZE-TERZE-PARTI.txt" target="_blank" rel="noopener">Licenze del software incluso</a></p></section>`;
  view.querySelector('#restore').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
}

/* ---------- pannelli ---------- */
let sheetToken = 0;
function openSheet(html) { sheetToken++; sheet.innerHTML = html; sheet.hidden = shade.hidden = false; sheet.scrollTop = 0; return sheetToken; }
function closeSheet() { sheetToken++; sheet.hidden = shade.hidden = true; sheet.innerHTML = ''; }
const head = (t) => `<div class="shead"><h2>${t}</h2><button class="close" data-act="close" aria-label="Chiudi">×</button></div>`;
const top = (c, p) => `<div class="top">${thumb(c, 'high')}<div><h3>${esc(c.name)}</h3><p class="mute">${esc(c.set.name)}<br>${esc(cat.printed(c))} · ${esc(cat.RARITY[c.rarity] || c.rarity)}</p><p class="price" id="p">${p}</p><p id="pc"></p></div></div>`;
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

function addSheet(card, { alts = [], sure = true } = {}) {
  const f = { v: card.variants[0].key, cond: DEF.cond, lang: DEF.lang, qty: 1, buy: null }, have = owned().get(card.id) || 0;
  const token = openSheet(`${head(alts.length ? (sure ? 'Riconosciuta' : 'È questa?') : 'Carta')}${top(card, '…')}
    ${card.twins ? `<div class="twin"><b>Originale o ristampa?</b><p>La ristampa porta il numero dell'originale, ma il valore cambia molto. Se sulla tua carta c'è il logo ${[...new Set((card.reprint ? [card] : card.twins).map((c) => (/30/.test(c.set.name) ? 'dei 30 anni' : 'dei 25 anni')))].join(' o ')}, è la ristampa.</p><div class="wrap">${[card, ...card.twins].sort((a, b) => (a.set.date < b.set.date ? -1 : 1)).map((c) => `<button class="chip" data-twin="${esc(c.id)}" aria-pressed="${c === card}">${esc(c.set.name)} · ${c.set.date.slice(0, 4)}</button>`).join('')}</div></div>` : ''}
    ${alts.length ? `<p class="mute" style="margin-bottom:6px">${sure ? 'Non è lei? Scegli tra le simili' : 'Lettura incerta: controlla il numero o scegli tra queste'}</p><div class="alts">${alts.map((c) => cell(c, 1, `${esc(c.set.code || c.set.id)} ${esc(cat.printed(c))}`, 'alt')).join('')}</div>` : ''}
    ${variantField(card, f.v)}${fields(f)}<div id="st"></div>${have ? `<p class="mute">Ne hai già ${have}.</p>` : ''}
    <div class="stack"><button class="btn" id="add">Aggiungi alla collezione</button>
    ${have ? '' : `<button class="btn alt" id="wish">${wish.has(card.id) ? 'Togli dai desideri' : 'Aggiungi ai desideri'}</button>`}
    <button class="btn alt" data-act="search">Cerca un'altra carta</button><a class="btn alt" id="cm" target="_blank" rel="noopener">Vedi le offerte su Cardmarket</a></div>`);
  let repaint = () => {};
  const link = () => { sheet.querySelector('#cm').href = cat.cardmarketUrl(card, cat.variantOf(card, f.v), sheet.querySelector('#lang').value); };
  bindForm(f, () => { link(); repaint(); });
  sheet.querySelector('#lang').onchange = link;
  link();
  repaint = () => livePrice(card, () => f.v, token);
  repaint();
  sheet.querySelectorAll('[data-act=alt]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); addSheet(cat.byId.get(b.dataset.id), { alts: [card, ...alts].filter((c) => c.id !== b.dataset.id), sure: true }); }; });
  sheet.querySelectorAll('[data-twin]').forEach((b) => { b.onclick = () => addSheet(cat.byId.get(b.dataset.twin), { alts, sure }); });
  sheet.querySelector('#add').onclick = async (e) => {
    e.target.disabled = true;
    readForm(f);
    localStorage.setItem('cond', DEF.cond = f.cond); DEF.lang = f.lang;
    try { await addItem(card, f); } catch (err) { e.target.disabled = false; return toast('Salvataggio non riuscito: memoria piena?'); }
    closeSheet();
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
  const token = openSheet(`${head('In collezione')}${top(r.card, '…')}<div id="st"></div><section class="chart" id="chart"></section>
    ${variantField(r.card, f.v)}${fields(f)}<div class="two"><div class="field"><label for="manual">Il tuo prezzo (€)</label><input id="manual" inputmode="decimal" placeholder="usa Cardmarket" value="${f.manual != null ? String(f.manual).replace('.', ',') : ''}"></div>
    <div class="field"><label for="note">Nota</label><input id="note" maxlength="200" placeholder="es. scatola 2" value="${esc(f.note || '')}"></div></div>
    <div class="stack"><button class="btn" id="save">Salva</button><a class="btn alt" id="cm" target="_blank" rel="noopener">Vedi le offerte su Cardmarket</a><button class="btn warn" id="del">Rimuovi dalla collezione</button></div>`);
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
    f.manual = m ? num(m) : null; f.note = sheet.querySelector('#note').value.trim();
    await store.put('items', f); items.set(id, f); await snapshot(); closeSheet(); render(true); toast('Salvata');
  };
  const d = sheet.querySelector('#del');
  d.onclick = async () => {
    if (!d.dataset.sure) { d.dataset.sure = 1; d.textContent = 'Tocca ancora per confermare'; return; }
    await store.del('items', id); items.delete(id); await snapshot(); closeSheet(); render(true); toast(`${r.card.name} rimossa`);
  };
}

function searchSheet() {
  openSheet(`${head('Cerca una carta')}<input class="search" id="sq" type="search" placeholder="Nome e numero, es. Charizard 6/165" aria-label="Cerca una carta" autocomplete="off"><div id="sr" class="list" style="margin:12px -16px 0;min-height:50vh"><div class="empty"><p>Scrivi almeno due lettere o il numero stampato.</p></div></div>`);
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
async function saveFile(name, type, text) {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const backup = () => saveFile(`godpack-${today()}.json`, 'application/json', JSON.stringify({ app: 'godpack', version: 1, items: [...items.values()], wish: [...wish.values()], prices: [...pr.prices.values()], days }));
function csv() {
  const q = (s) => { const t = String(s == null ? '' : s); return `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; }, n = (x) => (x ? x.toFixed(2).replace('.', ',') : '');
  const lines = [['Nome', 'Set', 'Sigla', 'Numero', 'Rarità', 'Versione', 'Condizione', 'Lingua', 'Quantità', 'Prezzo', 'Totale', 'Pagata', 'Media 30 gg', 'Aggiunta', 'Nota']];
  for (const r of rows()) lines.push([r.card.name, r.card.set.name, r.card.set.code, r.card.num, cat.RARITY[r.card.rarity] || r.card.rarity, cat.variantLabel(r.v.key), r.it.cond, r.it.lang, r.it.qty, n(r.price), n(r.price * r.it.qty), n(r.it.buy), n(r.q && r.q.avg30), r.it.added.slice(0, 10), r.it.note]);
  return saveFile(`collezione-${today()}.csv`, 'text/csv', `\ufeff${lines.map((l) => l.map(q).join(';')).join('\r\n')}`);
}
async function restore(file) {
  let d;
  try {
    d = JSON.parse(await file.text());
    if (d.app !== 'godpack' || !Array.isArray(d.items) || !d.items.every((i) => typeof i.id === 'string' && typeof i.cid === 'string' && typeof i.v === 'string' && typeof i.added === 'string' && COND[i.cond] && LANG[i.lang] && i.qty > 0)) throw new Error();
    for (const p of d.prices || []) if (typeof p.cm !== 'number' || !p.last || !Array.isArray(p.hist)) throw new Error();
  } catch (e) { return toast('Questo file non è una copia valida'); }
  const go = () => store.replaceAll(d).then(async () => { closeSheet(); await loadData(); render(); updatePrices(); toast(`${plural(d.items.length, 'voce ripristinata', 'voci ripristinate')}`); }, () => toast('Ripristino non riuscito, collezione invariata'));
  if (!items.size) return go();
  openSheet(`${head('Sostituire la collezione?')}<p>Le ${items.size} voci attuali verranno sostituite dalle ${d.items.length} della copia.</p><div class="stack"><button class="btn" id="yes">Sostituisci</button><button class="btn alt" data-act="close">Annulla</button></div>`);
  sheet.querySelector('#yes').onclick = go;
}

/* ---------- avvio ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab],[data-act]');
  if (!b || b.disabled) return;
  if (b.dataset.tab) { if (tab === b.dataset.tab && tab === 'scan') return; tab = b.dataset.tab; openSet = null; limit = 80; render(); return; }
  const id = b.dataset.id;
  ({
    close: closeSheet, search: searchSheet, item: () => itemSheet(id), card: () => addSheet(cat.byId.get(id)),
    grid: () => { ui.grid = !ui.grid; localStorage.setItem('grid', ui.grid ? '1' : '0'); render(true); },
    filter: () => { ui.filter = id; limit = 80; render(true); }, morerows: () => { limit += 80; render(true); },
    set: () => { openSet = cat.sets.find((s) => s.id === id); ui.missing = 'all'; render(); }, sets: () => { openSet = null; render(); },
    missing: () => { ui.missing = id; render(true); }, refresh: () => updatePrices(true), backup, csv,
  }[b.dataset.act] || (() => {}))();
});
shade.onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
addEventListener('resize', scan.layout);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (tab === 'scan') scan.stop(); } else { if (tab === 'scan') scanView(); updatePrices(); }
});
async function loadData() {
  items.clear(); wish.clear(); pr.prices.clear();
  for (const i of await store.all('items')) items.set(i.id, i);
  for (const w of await store.all('wish')) wish.set(w.cid, w);
  days = await store.all('days');
  await pr.load();
}
(async () => {
  try {
    await Promise.all([cat.load(), store.open()]);
    await loadData();
    render();
    updatePrices();
  } catch (e) {
    view.innerHTML = '<p class="loading">Non riesco ad aprire il raccoglitore. Controlla la connessione, esci dalla navigazione privata e riapri.</p>';
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
