// Sito di sola lettura: mostra la collezione che l'iPhone ha inviato in un repository GitHub.
import * as cat from '../js/catalog.js';
import * as pr from '../js/prices.js';
import * as gh from '../js/github.js';
import { icon } from '../js/icons.js';
import { lineChart } from '../js/chart.js';
import { norm } from '../js/match.js';
import { VERSION, DATE, newest } from '../js/version.js';
import * as cl from '../js/classi.js';
import * as dati from '../js/dati.js';
import { artist, dex, artistCards, dexCards } from '../js/dati.js';
import * as net from '../js/dettagli.js';
import * as media from '../js/media.js';
import { TINT, ty, rules } from '../js/testo.js';
import * as st from './story.js';
import * as mu from './museo.js';
import { create } from './enciclopedia.js';

const $ = (q, e = document) => e.querySelector(q), view = $('#view');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const eur = (n, short) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: short && n >= 100 ? 0 : 2 });
const plural = (n, a, b) => `${n.toLocaleString('it-IT')} ${n === 1 ? a : b}`;
const COND = { MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' };
const LANG = { IT: 'Italiano', EN: 'Inglese', JP: 'Giapponese', FR: 'Francese', DE: 'Tedesco', ES: 'Spagnolo' };
const rar = (c) => cat.RARITY[c.rarity] || c.rarity;

/* ---------- collezioni configurate su questo computer ---------- */
const KEY = 'pc.collections';
let books = [];
try { books = (JSON.parse(localStorage.getItem(KEY)) || []).filter((b) => b && gh.parseRepo(b.repo)); } catch (e) { /* nessuna */ }
const keep = () => localStorage.setItem(KEY, JSON.stringify(books));
const link = new URLSearchParams(location.search).get('repo'); // collegamento diretto a una collezione pubblica
let open = null; // { cfg, data, photo, rows, own }

async function loadBook(cfg) {
  const { data, head, photo } = await gh.open(cfg);
  if (!data) throw new gh.SyncError('Il repository non contiene ancora una collezione: sincronizza prima dall’iPhone.');
  pr.prices.clear();
  for (const p of data.prices || []) if (p && typeof p.cm === 'number' && p.last && Array.isArray(p.hist)) pr.prices.set(p.cm, p);
  const rows = data.items.map((it) => { const card = cat.byId.get(it.cid); return card && it.qty > 0 ? { it, card, v: cat.variantOf(card, it.v) } : null; }).filter(Boolean);
  const own = new Map();
  for (const r of rows) own.set(r.card.id, (own.get(r.card.id) || 0) + r.it.qty);
  const got = new Map();
  open = { cfg, data, rows, own, has: (id) => head.files.has(`foto/${id}.jpg`), photo: (id) => { if (!got.has(id)) got.set(id, photo(id).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null)); return got.get(id); } };
}
const quote = (r) => pr.quote(r.card, r.v);
const price = (r) => { if (r.it.manual != null) return r.it.manual; const q = quote(r); return q ? q.value : 0; };
const total = (rs) => rs.reduce((s, r) => s + price(r) * r.it.qty, 0);
const pieces = (rs) => rs.reduce((s, r) => s + r.it.qty, 0);
const trend = (r) => { const q = quote(r); return r.it.manual == null && q && q.avg30 && q.trend ? q.trend / q.avg30 - 1 : 0; };

/* ---------- dati aggiuntivi ---------- */
let dexData = null, enc = null;
async function loadExtra() {
  const get = async (f, raw) => { const r = await fetch(`../data/${f}`); if (!r.ok) throw new Error('dati non disponibili'); return raw ? new Uint8Array(await r.arrayBuffer()) : r.json(); };
  const [m, k] = await Promise.all([get('museo.json'), get('colori.bin', true), dati.load()]);
  dexData = dati.dexData;
  st.prepare(cat.sets, { artist, dex }); mu.prepare(cat.cards, k, m);
  enc = create({ view, esc, plural, href, pic, tile, wall, cat, artist, dex, artistCards, dexCards, dexData, setMark, bar, drawing, lost, byValue, own: (c) => open.own.has(c.id) });
}
const form = (n, c) => net.form(dexData, n, c), artwork = net.artwork, line = (n) => net.line(dexData, n);
const flavor = (n) => net.flavor(n, dexData.versions), details = net.details;

/* ---------- pezzi di pagina ---------- */
// Immagine italiana, poi inglese, poi la tua foto; se manca tutto resta il nome. Con le immagini ufficiali spente solo la tua foto.
const shotOf = (id) => open && open.rows.find((x) => x.card.id === id && x.it.photo && open.has(x.it.photo));
const pic = (c, q = 'low', eager = false) => `<span class="pic"><span class="none">${esc(c.name)}<small>${esc(cat.printed(c))}</small></span>${media.on() ? `<img ${eager ? '' : 'loading="lazy"'} alt="${esc(c.name)}" src="${cat.image(c, q)}" data-en="${c.it ? cat.image(c, q, 'en') : ''}" data-cid="${esc(c.id)}">` : shotOf(c.id) ? `<img alt="La tua ${esc(c.name)}" data-shot="${esc(c.id)}">` : ''}</span>`;
const drawing = (id) => (media.on() ? `<img loading="lazy" alt="" src="${artwork(id)}">` : '');
// Le tue foto si leggono dal repository solo quando entrano nello schermo.
const lazy = new IntersectionObserver((es) => es.forEach(async (e) => { if (!e.isIntersecting) return; const i = e.target, r = shotOf(i.dataset.shot); lazy.unobserve(i); const u = r && await open.photo(r.it.photo); if (u) i.src = u; else i.remove(); }), { rootMargin: '300px' });
new MutationObserver(() => view.querySelectorAll('[data-shot]').forEach((i) => { if (!i.dataset.seen) { i.dataset.seen = 1; lazy.observe(i); } })).observe(view, { childList: true, subtree: true });
document.addEventListener('error', async (e) => {
  const i = e.target;
  if (i.tagName !== 'IMG') return;
  if (i.dataset.en) { i.src = i.dataset.en; i.dataset.en = ''; return; }
  const r = i.dataset.cid && shotOf(i.dataset.cid);
  delete i.dataset.cid;
  const u = r && await open.photo(r.it.photo);
  if (u) i.src = u; else i.remove();
}, true);
document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG' && e.target.parentNode && e.target.parentNode.classList.contains('pic')) e.target.parentNode.classList.add('ok'); }, true);
const href = (...p) => `#/${p.map(encodeURIComponent).join('/')}`;
const tile = (c, foot = '', cls = '') => { const n = open ? open.own.get(c.id) || 0 : 0; return `<a class="tile ${n || !open ? '' : 'miss'} ${cls}" href="${href('carta', c.id)}">${pic(c)}${n > 1 ? `<i class="n">×${n}</i>` : ''}<b>${esc(c.name)}</b><small>${foot || `${esc(c.set.name)} · ${esc(cat.printed(c))}`}</small></a>`; };
const change = (p) => (Math.abs(p) < 0.005 ? '' : `<span class="${p > 0 ? 'up' : 'down'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p * 100).toFixed(0)}%</span>`);
const wall = (l, foot, cls = '') => `<div class="wall ${cls}">${l.map((c) => tile(c, foot && foot(c))).join('')}</div>`;
const setMark = (s) => (media.on() ? `<img class="logo-set" loading="lazy" alt="" src="${cat.logo(s)}">` : '');
const ownedIn = (l) => l.filter((c) => open.own.has(c.id)).length;
const cmNote = () => { const d = [...pr.prices.values()].reduce((m, p) => (p.last.d > m ? p.last.d : m), ''); return d ? `<p class="mute">Valori dai prezzi Cardmarket del ${st.longDate(d)}</p>` : ''; };
const bar = (n, all) => `<span class="prog" role="img" aria-label="${n} su ${all}"><i style="width:${all ? (n / all) * 100 : 0}%"></i></span>`;
const byValue = (l) => { const m = new Map(open.rows.map((r) => [r.card.id, Math.max(0, price(r))])); return [...l].sort((a, b) => (m.get(b.id) || -1) - (m.get(a.id) || -1)); };
const dateOf = (t) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

/* ---------- pagine ---------- */
function home() {
  const rs = open.rows;
  if (!rs.length) { view.innerHTML = '<section class="empty"><h1>La collezione è vuota</h1><p>Le carte che scansioni con l’iPhone compariranno qui alla prossima sincronizzazione.</p></section>'; return; }
  const top = [...rs].sort((a, b) => price(b) - price(a)), star = top[0], days = open.data.days || [];
  const sets = new Map(), arts = new Map(), kinds = new Map();
  for (const id of open.own.keys()) { const c = cat.byId.get(id); sets.set(c.set, (sets.get(c.set) || 0) + 1); const a = artist(c); if (a) arts.set(a, (arts.get(a) || 0) + 1); kinds.set(rar(c), (kinds.get(rar(c)) || 0) + 1); }
  const near = [...sets].map(([s, n]) => ({ s, n, p: n / s.cards.length })).sort((a, b) => b.p - a.p).slice(0, 6), big = [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 7);
  const news = [...rs].sort((a, b) => (a.it.added < b.it.added ? 1 : -1)).slice(0, 12), moves = rs.filter((r) => Math.abs(trend(r)) > 0.03 && price(r) >= 0.5).sort((a, b) => Math.abs(trend(b)) - Math.abs(trend(a))).slice(0, 6);
  view.innerHTML = `<section class="lead"><div><h1>${eur(total(rs))}</h1><p class="big">${plural(pieces(rs), 'carta', 'carte')}, ${plural(open.own.size, 'diversa', 'diverse')}, da ${plural(sets.size, 'espansione', 'espansioni')}</p>${cmNote()}<div class="chart" id="worth"></div></div>
    <a class="star" href="${href('carta', star.card.id)}"><span class="tilt">${pic(star.card, 'high', true)}</span><span><small>La più preziosa</small><b>${esc(star.card.name)}</b>${eur(price(star))}</span></a></section>
    <section><h2>Appena aggiunte <a href="${href('carte')}">Tutte le carte</a></h2><div class="shelf">${news.map((r) => tile(r.card, `${dateOf(r.it.added)}${price(r) ? ` · ${eur(price(r))}` : ''}`)).join('')}</div></section>
    <div class="cols"><section><h2>Le espansioni più complete <a href="${href('espansioni')}">Tutte</a></h2>${near.map(({ s, n }) => `<a class="line" href="${href('espansione', s.id)}"><span><b>${esc(s.name)}</b><small>${n} di ${s.cards.length}</small></span>${bar(n, s.cards.length)}</a>`).join('')}</section>
    <section><h2>Per rarità</h2><table class="bars"><tbody>${big.map(([k, n]) => `<tr><th scope="row">${esc(k)}</th><td>${bar(n, big[0][1])}</td><td class="num">${n}</td></tr>`).join('')}</tbody></table></section>
    <section><h2>Gli illustratori che hai di più <a href="${href('illustratori')}">Tutti</a></h2>${[...arts].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a, n]) => `<a class="line" href="${href('illustratore', a)}"><span><b>${esc(a)}</b><small>${plural(n, 'carta', 'carte')}</small></span></a>`).join('')}</section>
    ${moves.length ? `<section><h2>Prezzi in movimento</h2>${moves.map((r) => `<a class="line" href="${href('carta', r.card.id)}"><span><b>${esc(r.card.name)}</b><small>${eur(price(r))} ${change(trend(r))}</small></span></a>`).join('')}<p class="mute">Rispetto alla media degli ultimi 30 giorni.</p></section>` : ''}</div>`;
  lineChart($('#worth'), days.map((d) => ({ d: d.d, v: d.v })), eur, 'Valore della collezione');
  tilt();
}

const ui = { sort: 'value', set: '', rarity: '', artist: '', kind: '', mode: 'grid', lim: 120 };
function cards() {
  const uniq = (f) => [...new Set(open.rows.map((r) => f(r.card)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
  const sel = (k, all, l) => `<label class="pickr"><span class="sr">${all}</span><select data-f="${k}"><option value="">${all}</option>${l.map((x) => `<option ${ui[k] === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
  const SORT = { value: 'Valore', added: 'Più recenti', name: 'Nome', set: 'Espansione e numero', trend: 'Variazione' };
  const by = { value: (a, b) => price(b) - price(a), added: (a, b) => (a.it.added < b.it.added ? 1 : -1), name: (a, b) => a.card.name.localeCompare(b.card.name, 'it'), trend: (a, b) => trend(b) - trend(a), set: (a, b) => (a.card.set === b.card.set ? a.card.set.cards.indexOf(a.card) - b.card.set.cards.indexOf(b.card) : a.card.set.date < b.card.set.date ? 1 : -1) };
  const l = open.rows.filter((r) => (!ui.set || r.card.set.name === ui.set) && (!ui.rarity || rar(r.card) === ui.rarity) && (!ui.artist || artist(r.card) === ui.artist) && (!ui.kind || cl.has(r.card, ui.kind))).sort(by[ui.sort]), cut = l.slice(0, ui.lim);
  view.innerHTML = `<section><h1>Le tue carte</h1><p class="big">${plural(pieces(l), 'carta', 'carte')}, ${eur(total(l))}</p>${cmNote()}
    <div class="filters">${sel('set', 'Ogni espansione', uniq((c) => c.set.name))}${sel('rarity', 'Ogni rarità', uniq(rar))}${sel('artist', 'Ogni illustratore', uniq(artist))}<label class="pickr"><span class="sr">Classe</span><select data-f="kind"><option value="">Ogni classe</option>${cl.KEYS.filter((k) => open.rows.some((r) => cl.has(r.card, k))).map((k) => `<option value="${k}" ${ui.kind === k ? 'selected' : ''}>${esc(cl.INFO[k].name)}</option>`).join('')}</select></label><label class="pickr">Ordina per <select data-f="sort">${Object.entries(SORT).map(([k, t]) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <span class="seg"><button data-mode="grid" aria-pressed="${ui.mode === 'grid'}">${icon('all')}Immagini</button><button data-mode="table" aria-pressed="${ui.mode === 'table'}">${icon('table')}Tabella</button></span></div>
    ${!l.length ? '<p class="mute">Nessuna carta con questi filtri.</p>' : ui.mode === 'grid' ? `<div class="wall">${cut.map((r) => tile(r.card, `${esc(r.card.set.name)}${price(r) ? ` · ${eur(price(r))}` : ''}`)).join('')}</div>`
    : `<div class="scroll"><table class="table"><thead><tr><th>Carta</th><th>Espansione</th><th>N.</th><th>Rarità</th><th>Versione</th><th>Stato</th><th class="num">Copie</th><th class="num">Prezzo</th><th class="num">30 giorni</th></tr></thead><tbody>${cut.map((r) => `<tr><td><a href="${href('carta', r.card.id)}">${esc(r.card.name)}</a></td><td><a href="${href('espansione', r.card.set.id)}">${esc(r.card.set.name)}</a></td><td>${esc(cat.printed(r.card))}</td><td>${esc(rar(r.card))}</td><td>${esc(cat.variantLabel(r.v.key))}</td><td>${r.it.cond} · ${r.it.lang}</td><td class="num">${r.it.qty}</td><td class="num">${price(r) ? eur(price(r)) : 'n.d.'}</td><td class="num">${change(trend(r)) || '–'}</td></tr>`).join('')}</tbody></table></div>`}
    ${l.length > ui.lim ? `<button class="btn" id="moreb">Mostra altre ${Math.min(120, l.length - ui.lim)}</button>` : ''}</section>`;
  view.querySelectorAll('[data-f]').forEach((s) => { s.onchange = () => { ui[s.dataset.f] = s.value; ui.lim = 120; cards(); $(`[data-f=${s.dataset.f}]`).focus(); }; });
  view.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { ui.mode = b.dataset.mode; cards(); }; });
  if ($('#moreb')) $('#moreb').onclick = () => { ui.lim += 120; cards(); };
}

function setList() {
  const series = new Map();
  for (const s of cat.sets) { const n = ownedIn(s.cards); (series.get(s.serieName) || series.set(s.serieName, []).get(s.serieName)).push({ s, n }); }
  const only = ui.onlyMine !== false;
  view.innerHTML = `<section><h1>Espansioni</h1><p class="mute">${cat.info.made ? `Catalogo aggiornato il ${cat.info.made}. ` : ''}Ultima uscita: <a href="${href('espansione', cat.info.last.id)}">${esc(cat.info.last.name)}</a></p><div class="filters"><span class="seg"><button data-o="1" aria-pressed="${only}">Con carte tue</button><button data-o="" aria-pressed="${!only}">Tutte</button></span></div>
    ${[...series].map(([name, l]) => { const k = only ? l.filter((x) => x.n) : l; return k.length ? `<h2>${esc(name)} <a href="${href('serie', k[0].s.serie)}">La serie</a></h2><div class="sets">${k.map(({ s, n }) => `<a class="set ${n ? '' : 'miss'}" href="${href('espansione', s.id)}">${setMark(s)}<b>${esc(s.name)}</b><small>${s.date.slice(0, 4)} · ${n} di ${s.cards.length}</small>${bar(n, s.cards.length)}</a>`).join('')}</div>` : ''; }).join('') || '<p class="mute">Ancora nessuna.</p>'}</section>`;
  view.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => { ui.onlyMine = !!b.dataset.o; setList(); }; });
}
const storyHtml = (s, short) => {
  const t = st.story(s, { artist, dex }), dexLink = (n) => `<a href="${href('pokemon', n)}">${esc(dexData.species[n] ? dexData.species[n].n : `n. ${n}`)}</a>`, some = (l, f, k) => `${l.slice(0, k).map(f).join(', ')}${l.length > k + 1 ? ` e altri ${l.length - k}` : l.length > k ? ` e ${f(l[k])}` : ''}`;
  return `<div class="story">${t.text.map((x) => `<p>${esc(x)}</p>`).join('')}
    ${t.kinds.length ? `<p>Qui compaiono per la prima volta: <b>${t.kinds.map(esc).join(', ')}</b>.</p>` : ''}
    ${t.pokemon.length ? `<p>Prima carta di sempre, in un’espansione, per ${some(t.pokemon, dexLink, short ? 6 : 24)}.</p>` : ''}
    ${t.artists.length ? `<p>Gli illustratori più presenti sono ${t.artists.slice(0, 3).map(([a, n]) => `<a href="${href('illustratore', a)}">${esc(a)}</a> (${n})`).join(', ')}.${!short && t.newArtists.length ? ` Esordiscono ${some(t.newArtists, (a) => `<a href="${href('illustratore', a)}">${esc(a)}</a>`, 10)}.` : ''}</p>` : ''}</div>`;
};
function oneSet(id) {
  const s = cat.sets.find((x) => x.id === id);
  if (!s) return lost();
  const n = ownedIn(s.cards), mine = open.rows.filter((r) => r.card.set === s), t = st.story(s, { artist, dex }), show = ui.show || 'all', l = s.cards.filter((c) => show === 'all' || (show === 'own') === open.own.has(c.id));
  view.innerHTML = `<section class="sethead"><div>${setMark(s)}<h1>${esc(s.name)}</h1><p class="big">${n} di ${s.cards.length} carte${mine.length ? `, ${eur(total(mine))}` : ''}</p>${mine.length ? cmNote() : ''}${bar(n, s.cards.length)}</div><div>${enc.setExtra(s)}${storyHtml(s)}${enc.setSource(s)}</div></section>
    <nav class="hop">${t.before ? `<a href="${href('espansione', t.before.id)}">← ${esc(t.before.name)}</a>` : '<span></span>'}${t.after ? `<a href="${href('espansione', t.after.id)}">${esc(t.after.name)} →</a>` : ''}</nav>
    <section><div class="filters"><span class="seg">${[['all', 'Tutte'], ['own', 'Possedute'], ['miss', 'Mancanti']].map(([k, x]) => `<button data-s="${k}" aria-pressed="${show === k}">${x}</button>`).join('')}</span></div>${l.length ? wall(l, (c) => `${esc(cat.printed(c))} · ${esc(rar(c))}`) : `<p class="mute">${show === 'miss' ? 'Non te ne manca nessuna.' : 'Non hai ancora carte di questa espansione.'}</p>`}</section>${enc.setScenes(s)}`;
  view.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => { ui.show = b.dataset.s; const y = scrollY; oneSet(id); scrollTo(0, y); }; });
}

function dexList() {
  const have = new Set([...open.own.keys()].flatMap((id) => dex(cat.byId.get(id)))), gens = dexData.regions, g = ui.gen || '1', l = Object.entries(dexData.species).filter(([, p]) => String(p.gen) === g);
  const got = l.filter(([n]) => have.has(+n)).length;
  view.innerHTML = `<section><h1>Pokédex</h1><p class="big">${have.size} Pokémon su ${Object.keys(dexData.species).length} hanno almeno una tua carta</p><div class="filters"><span class="seg">${Object.entries(gens).map(([k, r]) => `<button data-g="${k}" aria-pressed="${k === g}">${esc(r)}</button>`).join('')}</span></div>
    <p class="mute">${esc(gens[g])}: ${got} di ${l.length}</p><div class="dex">${l.map(([n, p]) => `<a class="${have.has(+n) ? '' : 'miss'}" href="${href('pokemon', n)}">${drawing(p.b[0])}<b>${esc(p.n)}</b><small>${n}</small></a>`).join('')}</div></section>`;
  view.querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => { ui.gen = b.dataset.g; dexList(); }; });
}
const STATS = ['PS', 'Attacco', 'Difesa', 'Att. speciale', 'Dif. speciale', 'Velocità'];
const it1 = (n) => n.toLocaleString('it-IT', { maximumFractionDigits: 1 });
function pokemonHtml(n, c, full) {
  const p = dexData.species[n];
  if (!p) return '';
  const { b, label } = form(n, c), fam = line(n), first = st.firstOf(n);
  return `<div class="mon">${media.on() ? `<img class="art" alt="Illustrazione ufficiale di ${esc(p.n)}" src="${artwork(b[0])}">` : ''}<div><${full ? 'h1' : 'h2'}>${full ? esc(p.n) : `<a class="plain" href="${href('pokemon', n)}">${esc(p.n)}</a>`}</${full ? 'h1' : 'h2'}>
    <p class="big">${esc(p.g)}${p.kind ? `, ${p.kind}` : ''}${label ? `, ${label}` : ''}</p><p>${b[3].map((t) => `<span class="type t${t}">${esc(dexData.types[t])}</span>`).join(' ')}</p>
    ${media.on() ? `<blockquote data-flavor="${n}"></blockquote>` : ''}
    <dl class="facts"><div><dt>Numero</dt><dd>${n}</dd></div><div><dt>Regione</dt><dd>${esc(dexData.regions[p.gen] || '')}</dd></div><div><dt>Altezza</dt><dd>${it1(b[1] / 10)} m</dd></div><div><dt>Peso</dt><dd>${it1(b[2] / 10)} kg</dd></div><div><dt>Abilità</dt><dd>${b[5].map(esc).join(', ')}</dd></div>${first ? `<div><dt>Prima espansione</dt><dd><a href="${href('espansione', first.id)}">${esc(first.name)}</a>, ${first.date.slice(0, 4)}</dd></div>` : ''}</dl></div>
    <table class="bars stats"><caption>Statistiche di base</caption><tbody>${b[4].map((v, i) => `<tr><th scope="row">${STATS[i]}</th><td>${bar(Math.min(v, 200), 200)}</td><td class="num">${v}</td></tr>`).join('')}</tbody></table></div>
    ${fam.length > 1 ? `<h3>Evoluzioni</h3><div class="fam">${fam.map((k) => { const q = dexData.species[k]; return `<a class="${k === +n ? 'now' : ''}" href="${href('pokemon', k)}">${drawing(q.b[0])}<b>${esc(q.n)}</b><small>${q.from ? `${esc(q.how || 'si evolve')} da ${esc(dexData.species[q.from].n)}` : 'forma iniziale'}</small></a>`; }).join('')}</div>` : ''}`;
}
async function fillFlavor() {
  for (const q of view.querySelectorAll('[data-flavor]')) {
    try { const l = await flavor(q.dataset.flavor); if (l.length) { const k = l.length - 1; q.innerHTML = `${esc(l[k][0])}<footer>dal Pokédex di ${esc(l[k][1])}</footer>${l.length > 1 && q.closest('.wide') ? `<details><summary>Altre ${l.length - 1} descrizioni</summary>${l.slice(0, k).reverse().map(([t, v]) => `<p>${esc(t)}<small>${esc(v)}</small></p>`).join('')}</details>` : ''}`; } else q.remove(); } catch (e) { q.remove(); }
  }
}
function pokemon(n) {
  if (!dexData.species[n]) return lost();
  const all = dexCards.get(+n) || [], mine = all.filter((c) => open.own.has(c.id)), rest = all.filter((c) => !open.own.has(c.id));
  view.innerHTML = `<section class="wide">${pokemonHtml(+n, null, true)}</section>${enc.pokemonExtra(n)}<section><h2>Le tue carte</h2>${mine.length ? wall(byValue(mine)) : '<p class="mute">Non ne hai ancora nessuna.</p>'}</section>${rest.length ? `<section><h2>Le altre carte esistenti</h2><p class="mute">${plural(rest.length, 'carta', 'carte')} nel catalogo</p>${wall(rest.slice(0, 60), null, 'show')}</section>` : ''}`;
  fillFlavor();
}

let turn = 0;
function oneCard(id) {
  const c = cat.byId.get(id), me = ++turn;
  if (!c) return lost();
  const mine = open.rows.filter((r) => r.card === c), a = artist(c), shot = mine.find((r) => r.it.photo && open.has(r.it.photo)), wished = (open.data.wish || []).some((w) => w.cid === id), i = c.set.cards.indexOf(c), near = [c.set.cards[i - 1], c.set.cards[i + 1]];
  view.innerHTML = `<article class="card"><div class="stage"><nav class="hop">${near[0] ? `<a href="${href('carta', near[0].id)}">← ${esc(near[0].num)}</a>` : '<span></span>'}${near[1] ? `<a href="${href('carta', near[1].id)}">${esc(near[1].num)} →</a>` : ''}</nav><span class="tilt" id="face">${pic(c, 'high', true)}</span>${shot && media.on() ? '<span class="seg"><button data-w="cat" aria-pressed="true">Catalogo</button><button data-w="me" aria-pressed="false">La mia</button></span>' : ''}</div>
    <div class="info"><h1>${esc(c.name)}</h1><p class="big"><a href="${href('espansione', c.set.id)}">${esc(c.set.name)}</a> · ${esc(cat.printed(c))} · ${esc(rar(c))}</p>
      ${cl.of(c).length ? `<p class="tags">${cl.of(c).map((k) => `<a href="${href('classe', k)}" title="${esc(cl.INFO[k].text)}">${esc(cl.INFO[k].name)}</a>`).join('')}</p>` : ''}
      <div id="money"></div>
      ${mine.length ? `<h2>${mine.length > 1 || mine[0].it.qty > 1 ? 'Le tue copie' : 'La tua copia'}</h2><ul class="copies">${mine.map((r) => `<li><b>${r.it.qty > 1 ? `${r.it.qty} × ` : ''}${esc(cat.variantLabel(r.v.key))}</b> ${COND[r.it.cond] || ''}, ${(LANG[r.it.lang] || '').toLowerCase()}, aggiunta il ${dateOf(r.it.added)}${r.it.buy != null ? `, pagata ${eur(r.it.buy)}` : ''}${r.it.note ? `<br><span class="mute">${esc(r.it.note)}</span>` : ''}</li>`).join('')}</ul>` : `<p class="note">${wished ? 'Ti manca, ma è nei tuoi desideri.' : 'Non è nella tua collezione.'}</p>`}
      <div id="rules">${media.on() ? '<p class="mute">Leggo il testo della carta…</p>' : ''}</div></div></article>${enc.cardScenes(c)}
    ${dex(c).map((n) => `<section>${pokemonHtml(n, c)}</section>`).join('')}
    <div class="cols two">${a ? `<section><h2>Illustrata da <a class="plain" href="${href('illustratore', a)}">${esc(a)}</a></h2>${(() => { const o = artistCards.get(a).filter((x) => x !== c), k = [...o.filter((x) => open.own.has(x.id)), ...o.filter((x) => !open.own.has(x.id))].slice(0, 5); return k.length ? `<div class="shelf show">${k.map((x) => tile(x)).join('')}</div>` : '<p class="mute">È la sua unica carta nel catalogo.</p>'; })()}</section>` : ''}
    <section><h2>L’espansione <a class="plain" href="${href('espansione', c.set.id)}">${esc(c.set.name)}</a></h2>${enc.setExtra(c.set)}${storyHtml(c.set, true)}</section></div>${enc.cardExtra(c)}`;
  const money = () => {
    const l = mine.length ? mine : [{ card: c, v: c.variants[0], it: { manual: null } }], el = $('#money'), q = quote(l[0]);
    if (!el) return;
    el.innerHTML = `${l.map((r) => { const k = quote(r); return `<p class="price">${price(r) ? eur(price(r)) : 'Prezzo n.d.'} <small>${mine.length > 1 ? `${esc(cat.variantLabel(r.v.key))} ` : ''}${r.it.manual != null ? 'tuo prezzo' : k ? change(trend(r)) : ''}</small></p>`; }).join('')}
      ${q ? `<dl class="facts"><div><dt>Minimo</dt><dd>${q.low ? eur(q.low) : '–'}</dd></div><div><dt>Media 7 giorni</dt><dd>${q.avg7 ? eur(q.avg7) : '–'}</dd></div><div><dt>Media 30 giorni</dt><dd>${q.avg30 ? eur(q.avg30) : '–'}</dd></div></dl><p class="mute">Guida prezzi Cardmarket del ${st.longDate(q.d)}, senza distinzione di lingua e condizione.${q.shared ? ' Questa versione non ha un prezzo separato.' : ''}</p><div class="chart" id="hist"></div>` : ''}<p><a href="${esc(cat.cardmarketUrl(c, l[0].v, l[0].it.lang || 'IT'))}" target="_blank" rel="noopener">Vedi su Cardmarket</a></p>`;
    if (q && q.hist.length > 1) lineChart($('#hist'), q.hist, eur, `Prezzo di ${c.name}`);
  };
  money();
  details(c).then((d) => {
    if (me !== turn) return;
    for (const p of pr.extract(d)) { const r = pr.record(pr.prices.get(p.idProduct), p); pr.prices.set(r.cm, r); }
    money(); if (media.on()) $('#rules').innerHTML = rules(d);
    $('.stage').style.setProperty('--tint', TINT[ty((d.types || [])[0])] || '#33415f');
  }).catch(() => { if (me === turn && media.on()) $('#rules').innerHTML = '<p class="mute">Testo della carta non disponibile adesso.</p>'; });
  view.querySelectorAll('[data-w]').forEach((b) => { b.onclick = async () => {
    const own = b.dataset.w === 'me', u = own && await open.photo(shot.it.photo);
    if (me !== turn || (own && !u)) return;
    view.querySelectorAll('[data-w]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $('#face').innerHTML = own ? `<span class="pic"><img alt="La tua ${esc(c.name)}" src="${u}"></span>` : pic(c, 'high', true);
  }; });
  tilt(); fillFlavor();
}
// La carta segue il puntatore, con un riflesso leggero.
function tilt() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  view.querySelectorAll('.tilt').forEach((t) => {
    t.onpointermove = (e) => { const b = t.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5; t.style.transform = `perspective(900px) rotateY(${x * 16}deg) rotateX(${-y * 16}deg)`; t.style.setProperty('--x', `${(x + 0.5) * 100}%`); t.style.setProperty('--y', `${(y + 0.5) * 100}%`); t.classList.add('on'); };
    t.onpointerleave = () => { t.style.transform = ''; t.classList.remove('on'); };
  });
}
function lost() { view.innerHTML = '<section class="empty"><h1>Pagina non trovata</h1><p><a href="#/">Torna alla collezione</a></p></section>'; }

/* ---------- collezioni e collegamento ---------- */
function bookList(msg = '') {
  const first = !books.length;
  view.innerHTML = `<section class="narrow"><h1>${first ? 'Apri la tua collezione' : 'Collezioni'}</h1>
    ${first ? '<p class="big">Questo sito mostra le carte che l’app Godpack sull’iPhone salva in un repository GitHub.</p><ol class="steps"><li>Sull’iPhone apri <b>Altro › Consulta dal PC</b> e collega un repository.</li><li>Qui scrivi lo stesso repository. Se è privato serve un token di sola lettura.</li></ol>' : books.map((b, i) => `<div class="book"><span><b>${esc(b.name || b.repo)}</b><small>${esc(b.repo)}${b.token ? '' : ', senza token'}</small></span>${open && open.cfg === b ? '<em>aperta</em>' : `<button class="btn" data-open="${i}">Apri</button>`}<button class="btn quiet" data-drop="${i}">Togli</button></div>`).join('')}
    <p class="down" role="alert">${esc(msg)}</p>
    <form id="add"><h2>${first ? 'Collega' : 'Aggiungi una collezione'}</h2><label>Repository<input name="repo" placeholder="nome/godpack-collezione" autocomplete="off" spellcheck="false" required value="${esc(link && gh.parseRepo(link) ? gh.parseRepo(link) : '')}"></label><label>Nome da mostrare <small>facoltativo</small><input name="name" autocomplete="off" maxlength="40"></label><label>Token <small>solo se il repository è privato</small><input name="token" type="password" autocomplete="off" placeholder="github_pat_…"></label>
    <p class="mute"><a href="${gh.newTokenUrl(false)}" target="_blank" rel="noopener">Crea un token di sola lettura</a>: in «Repository access» scegli «Only select repositories» e il tuo repository. Resta salvato in questo browser: non farlo su un computer condiviso.</p><button class="btn main">Apri la collezione</button></form>
    <p class="mute">Vuoi usare l’app su questo computer? <a href="../?app">Apri Godpack</a></p></section>`;
  view.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => use(books[b.dataset.open]); });
  view.querySelectorAll('[data-drop]').forEach((b) => { b.onclick = () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Conferma'; return; } const [x] = books.splice(b.dataset.drop, 1); keep(); if (open && open.cfg === x) open = null; top(); bookList(); }; });
  $('#add').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), repo = gh.parseRepo(f.get('repo')), go = $('#add .main'), err = $('[role=alert]');
    if (!repo) { err.textContent = 'Scrivi il repository come nome/repository.'; return; }
    go.disabled = true; go.textContent = 'Apro…'; err.textContent = '';
    const b = { repo, name: f.get('name').trim(), token: f.get('token').trim() };
    try { await loadBook(b); } catch (x) { err.textContent = x instanceof gh.SyncError ? x.message + (b.token || !/non trovato/.test(x.message) ? '' : ' Se è privato serve il token.') : 'Non riesco ad aprire questa collezione.'; go.disabled = false; go.textContent = 'Riprova'; return; }
    books = [b, ...books.filter((x) => x.repo !== repo)]; keep(); top();
    if (location.hash === '#/' || !location.hash) route(); else location.hash = '#/';
  };
}
async function use(b) {
  view.innerHTML = '<p class="wait">Apro la collezione…</p>';
  try { await loadBook(b); books = [b, ...books.filter((x) => x !== b)]; keep(); top(); if (location.hash === '#/' || !location.hash) route(); else location.hash = '#/'; } catch (e) { open = null; top(); bookList(e instanceof gh.SyncError ? `${b.repo}: ${e.message}` : 'Non riesco ad aprire questa collezione.'); }
}

/* ---------- cornice e navigazione ---------- */
const NAV = [['', 'Panoramica'], ['carte', 'Carte'], ['espansioni', 'Espansioni'], ['classi', 'Classi'], ['pokedex', 'Pokédex'], ['illustratori', 'Illustratori'], ['arte', 'Arte']];
const PARENT = { carta: 'carte', espansione: 'espansioni', classe: 'classi', pokemon: 'pokedex', illustratore: 'illustratori', stanza: 'arte', colore: 'arte', unite: 'arte', racconti: 'arte', serie: 'arte' };
function top(page = '') {
  $('#nav').innerHTML = open ? NAV.map(([k, t]) => `<a href="#/${k}" ${k === (PARENT[page] || page) ? 'aria-current="page"' : ''}>${t}</a>`).join('') : '';
  $('.find').hidden = !open;
  $('#who').innerHTML = open ? `<b>${esc(open.cfg.name || open.cfg.repo.split('/')[1])}</b><small>aggiornata ${dateOf(open.data.saved)}</small>` : '';
}
function route() {
  const [page = '', arg = ''] = location.hash.replace(/^#\/?/, '').split('/').map((x) => { try { return decodeURIComponent(x); } catch (e) { return ''; } });
  turn++; $('#hits').hidden = true;
  top(page); paintMedia();
  if (!open || page === 'collezioni') { bookList(); return; }
  ({ '': home, carte: cards, espansioni: setList, pokedex: dexList, carta: oneCard, espansione: oneSet, pokemon, ...enc.pages }[page] || lost)(arg);
  scrollTo(0, 0);
  const h = $('h1', view); document.title = `${h && page ? `${h.textContent} · ` : ''}Godpack`;
}
addEventListener('hashchange', route);
const q = $('#q'), hits = $('#hits');
q.oninput = () => {
  const t = norm(q.value);
  if (t.length < 2) { hits.hidden = true; return; }
  const has = (s) => norm(s).includes(t), row = (u, a, b) => `<a href="${u}"><b>${esc(a)}</b><small>${esc(b)}</small></a>`, group = (h, l) => (l.length ? `<h3>${h}</h3>${l.join('')}` : '');
  const cs = cat.cards.filter((c) => has(`${c.name} ${c.num}`)).sort((a, b) => open.own.has(b.id) - open.own.has(a.id)).slice(0, 7);
  hits.innerHTML = group('Carte', cs.map((c) => row(href('carta', c.id), c.name, `${c.set.name} · ${cat.printed(c)}${open.own.has(c.id) ? ' · ce l’hai' : ''}`)))
    + group('Pokémon', Object.entries(dexData.species).filter(([, p]) => has(p.n)).slice(0, 4).map(([n, p]) => row(href('pokemon', n), p.n, p.g)))
    + group('Espansioni', cat.sets.filter((s) => has(`${s.name} ${s.code}`)).slice(0, 4).map((s) => row(href('espansione', s.id), s.name, s.date.slice(0, 4))))
    + group('Illustratori', [...artistCards].filter(([a]) => has(a)).slice(0, 4).map(([a, l]) => row(href('illustratore', a), a, plural(l.length, 'carta', 'carte'))))
    + group('Arte', enc.search(has).map((k) => row(...k))) || '<p class="mute">Nessun risultato</p>';
  hits.hidden = false;
};
hits.onclick = (e) => { if (e.target.closest('a')) { hits.hidden = true; q.value = ''; } };
q.onkeydown = (e) => { if (e.key === 'Enter' && $('a', hits) && !hits.hidden) { $('a', hits).click(); } };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hits.hidden = true; if (e.key === '/' && !/INPUT|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });
document.addEventListener('click', (e) => { if (!e.target.closest('#hits,.find')) hits.hidden = true; });

/* ---------- immagini e testi ufficiali: spenti finché non li attivi ---------- */
let asking = false;
function paintMedia() {
  const box = $('#media'), b = $('#official');
  document.body.classList.toggle('noimg', !media.on());
  b.textContent = media.on() ? 'Spegni immagini e testi ufficiali' : 'Attiva immagini e testi ufficiali';
  b.hidden = !open; box.hidden = !open || (media.asked() && !asking);
  if (box.hidden) { box.innerHTML = ''; return; }
  if (box.innerHTML) return;
  box.innerHTML = `<div><h2>Vuoi caricare immagini e testi ufficiali?</h2><p>Godpack non li contiene. Può leggere immagini e testi delle carte, disegni e descrizioni del Pokédex da due archivi gratuiti, TCGdex e PokeAPI. Sono opere di Nintendo e The Pokémon Company e questi archivi <b>non sono ufficiali</b>: attivali solo per uso personale.</p><p class="mute">Senza, vedi le tue foto oppure nome e numero. La scelta vale per questo browser e si cambia in fondo a ogni pagina.</p></div><p><button class="btn" data-m="1">Sì, attiva</button><button class="btn" data-m="0">No, senza immagini ufficiali</button></p>`;
  box.querySelectorAll('[data-m]').forEach((x) => { x.onclick = () => setMedia(x.dataset.m === '1'); });
}
async function setMedia(v) { asking = false; const done = media.set(v); route(); await done; }
$('#official').onclick = () => { if (media.on()) setMedia(false); else { asking = true; paintMedia(); scrollTo(0, 0); $('#media [data-m]').focus(); } };

/* ---------- versione del sito ---------- */
const ver = $('#ver');
let next = '', seen = 0; // next: versione più recente già pubblicata; seen: ultimo controllo
const paintVer = (t, cls = '') => { ver.className = cls; ver.innerHTML = `<span><b>${next ? 'Aggiorna' : `v${VERSION}`}</b><small>${t}</small></span>${icon('refresh')}`; ver.title = next ? `Hai la ${VERSION}, è uscita la ${next}` : `Versione del ${DATE}. Clicca per controllare di nuovo`; };
async function checkVer() {
  if (ver.disabled) return;
  ver.disabled = true; seen = Date.now(); paintVer('controllo…', 'spin');
  try { const v = await newest(); next = v === VERSION ? '' : v; paintVer(next ? `alla ${esc(next)}` : 'è l’ultima', next ? 'new' : ''); } catch (e) { next = ''; paintVer('non verificata'); }
  ver.disabled = false;
}
// Riscarica i file del sito e riapre la stessa pagina. Collezioni e token non si toccano.
async function update() {
  ver.disabled = true; paintVer('scarico…', 'new spin');
  const files = [...new Set([location.href.split(/[?#]/)[0], ...performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && !u.includes('?'))])];
  try {
    // Se qui è stata aperta anche l'app, i file arrivano dalla sua copia salvata: prima si aggiorna quella.
    const root = new URL('../', location.href).href, sw = 'serviceWorker' in navigator && (await navigator.serviceWorker.getRegistrations()).find((r) => r.scope === root);
    if (sw) {
      await sw.update().catch(() => {});
      const ready = async () => sw.active && !sw.installing && !sw.waiting && sw.active.state === 'activated' && await caches.has(`godpack-${next}`);
      for (let n = 0; n < 50 && !await ready(); n++) await new Promise((ok) => setTimeout(ok, 500));
      if (await ready()) { const c = await caches.open(`godpack-${next}`); for (const u of files) if (u.startsWith(`${root}pc/`)) await c.delete(u); } else { await sw.unregister(); for (const k of await caches.keys()) if (/^godpack-\d/.test(k)) await caches.delete(k); }
    }
    const got = await Promise.all(files.map((u) => fetch(u, { cache: 'reload' })));
    if (got.some((r) => r.status >= 500)) throw new Error('sito non raggiungibile');
    location.reload();
  } catch (e) { paintVer('riprova', 'new'); ver.disabled = false; }
}
ver.onclick = () => (next ? update() : checkVer());
document.addEventListener('visibilitychange', () => { if (!document.hidden && !next && Date.now() - seen > 6e5) checkVer(); });
checkVer();

(async () => {
  try { await cat.load(); await loadExtra(); } catch (e) { view.innerHTML = '<p class="wait">Non riesco a caricare il catalogo. Controlla la connessione e ricarica la pagina.</p>'; return; }
  const shared = link && gh.parseRepo(link), b = shared ? books.find((x) => x.repo === shared) || { repo: shared, name: '', token: '' } : books[0];
  if (!b) { route(); return; }
  try { await loadBook(b); route(); } catch (e) { top(); bookList(e instanceof gh.SyncError ? `${b.repo}: ${e.message}` : 'Non riesco ad aprire questa collezione.'); }
})();
