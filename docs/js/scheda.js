// Scheda completa di una carta: ce l'hai o no, classi, testo, Pokémon, illustratore, espansione.
import * as cl from './classi.js';
import * as dati from './dati.js';
import { icon } from './icons.js';
import { details, flavor, artwork, form, line } from './dettagli.js';
import { rules } from './testo.js';
import * as media from './media.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n0 = (n) => n.toLocaleString('it-IT'), it1 = (n) => n.toLocaleString('it-IT', { maximumFractionDigits: 1 });
const copies = (n) => `${n} ${n === 1 ? 'copia' : 'copie'}`;
const longDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });

// l: copie possedute, già descritte; own: carta -> quante
export function verdict(card, l, own) {
  const n = own.get(card.id) || 0, s = card.set, got = s.cards.filter((c) => own.has(c.id)).length, other = !n && (card.twins || []).find((c) => own.has(c.id));
  return `<div class="have ${n ? 'yes' : 'no'}">${icon(n ? 'check' : 'heart')}<div><b>${n ? `Ce l’hai già: ${copies(n)}` : 'Ti manca'}</b><small>${n ? l.map(esc).join('<br>') : other ? `Hai però quella di ${esc(other.set.name)}` : got ? `Di ${esc(s.name)} ne hai ${got} su ${s.cards.length}` : `Sarebbe la prima di ${esc(s.name)}`}</small></div></div>`;
}
export const tags = (card) => (cl.of(card).length ? `<p class="tags">${cl.of(card).map((k) => `<span>${esc(cl.INFO[k].name)}</span>`).join('')}</p>` : '');

const mini = (c, n, thumb) => `<button data-act="look" data-id="${esc(c.id)}" class="${n ? '' : 'miss'}">${thumb(c, 'low', n > 1 ? `<i class="badge">${n}</i>` : '')}<small>${esc(c.set.name)}</small></button>`;
// Prima le tue, poi le più recenti.
function shelf(l, own, thumb) {
  const mine = l.filter((c) => own.has(c.id)), rest = l.filter((c) => !own.has(c.id)).sort((a, b) => (a.set.date < b.set.date ? 1 : -1));
  return l.length ? `<div class="others mini">${[...mine, ...rest].slice(0, 12).map((c) => mini(c, own.get(c.id) || 0, thumb)).join('')}</div>` : '';
}
const count = (l, own) => { const n = l.filter((c) => own.has(c.id)).length; return n ? `Ne hai ${n0(n)} su ${n0(l.length)}` : `${n0(l.length)} ${l.length === 1 ? 'carta' : 'carte'}, nessuna tua`; };

function pokemon(n, card, own, thumb) {
  const D = dati.dexData, p = D.species[n];
  if (!p) return '';
  const { b, label } = form(D, n, card), fam = line(D, n), all = (dati.dexCards.get(n) || []).filter((c) => c !== card);
  return `<section class="about"><h3>${esc(p.n)}</h3><div class="mon">${media.on() ? `<img alt="Illustrazione ufficiale di ${esc(p.n)}" src="${artwork(b[0])}">` : ''}<div><p>${esc(p.g)}${p.kind ? `, ${esc(p.kind)}` : ''}${label ? `, ${label}` : ''}</p>
    <p class="tags">${b[3].map((t) => `<span>${esc(D.types[t])}</span>`).join('')}</p><p class="mute">N. ${n} · ${esc(D.regions[p.gen] || '')}<br>${it1(b[1] / 10)} m, ${it1(b[2] / 10)} kg</p></div></div>
    ${media.on() ? `<p class="quote" data-flavor="${n}"></p>` : ''}
    ${fam.length > 1 ? `<p><span class="mute">Evoluzioni</span> ${fam.map((k) => (k === n ? `<b>${esc(D.species[k].n)}</b>` : esc(D.species[k].n))).join(', ')}</p>` : ''}
    ${all.length ? `<p class="mute">Altre sue carte. ${count(all, own)}</p>${shelf(all, own, thumb)}` : ''}</section>`;
}

export function about(card, own, thumb) {
  const a = dati.artist(card), works = (dati.artistCards.get(a) || []).filter((c) => c !== card), s = card.set, got = s.cards.filter((c) => own.has(c.id)).length, ks = cl.of(card);
  return `${media.on() ? `<section class="about" id="text"><h3>Il testo della carta</h3><p class="mute">${navigator.onLine ? 'Lo leggo…' : 'Serve la connessione.'}</p></section>` : '<section class="about"><p class="mute">Immagini e testi ufficiali sono spenti.</p><button class="back" data-act="media">Scegli se caricarli</button></section>'}
    ${ks.length ? `<section class="about"><h3>${ks.length > 1 ? 'Le sue classi' : 'La sua classe'}</h3><div class="kinds">${ks.map((k) => `<button data-act="kind" data-id="${k}"><b>${esc(cl.INFO[k].name)}</b><small>${esc(cl.INFO[k].text)}</small><small>${count(cl.cards(k), own)}</small></button>`).join('')}</div></section>` : ''}
    ${dati.dex(card).map((n) => pokemon(n, card, own, thumb)).join('')}
    ${a ? `<section class="about"><h3>Illustrata da ${esc(a)}</h3>${works.length ? `<p class="mute">Altre sue carte. ${count(works, own)}</p>${shelf(works, own, thumb)}` : '<p class="mute">È la sua unica carta nel catalogo.</p>'}</section>` : ''}
    <section class="about"><h3>${esc(s.name)}</h3><p>Uscita il ${longDate(s.date)}${s.serieName && s.serieName !== s.name ? `, serie ${esc(s.serieName)}` : ''}.</p><button class="prog" data-act="openset" data-id="${esc(s.id)}"><span><b>Apri il set</b><small>${got} di ${s.cards.length}</small></span><i><b style="width:${(got / s.cards.length) * 100}%"></b></i></button></section>`;
}
// Le parti in rete arrivano dopo; se mancano, la sezione sparisce o lo dice.
export function complete(box, card) {
  const text = box.querySelector('#text');
  if (text && navigator.onLine) details(card).then((d) => { text.innerHTML = `<h3>Il testo della carta</h3>${rules(d)}`; }).catch(() => { text.querySelector('p').textContent = 'Non disponibile adesso.'; });
  box.querySelectorAll('[data-flavor]').forEach((q) => {
    if (!navigator.onLine) return q.remove();
    return flavor(+q.dataset.flavor, dati.dexData.versions).then((l) => { if (!l.length) return q.remove(); const [t, v] = l[l.length - 1]; q.innerHTML = `${esc(t)}<small>dal Pokédex di ${esc(v)}</small>`; return 0; }).catch(() => q.remove());
  });
  box.querySelectorAll('.mon img').forEach((i) => { i.onerror = () => i.remove(); });
}
