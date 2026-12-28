// Pagine dell'enciclopedia: stanze d'arte, illustratori, serie, scene unite, storie, colori. Riceve da pc.js i pezzi comuni.
import * as cl from '../js/classi.js';
import * as mu from './museo.js';
import * as st from './story.js';
import { ARTISTS, ROOMS, COLORS, ERAS, BULBA } from './arte.js';
import { SETS } from './espansioni.js';

export function create(x) {
  const { view, esc, plural, href, pic, tile, wall, cat, artist, dex, artistCards, dexCards, dexData, setMark, bar, own, lost, byValue } = x;
  const wiki = (p) => `${BULBA}${encodeURIComponent(p.replace(/ /g, '_'))}`;
  const CC = ' <a href="https://creativecommons.org/licenses/by-nc-sa/2.5/deed.it" target="_blank" rel="license noopener">(CC BY-NC-SA 2.5)</a>';
  const src = (l) => `<p class="src">${l.length > 1 ? 'Fonti' : 'Fonte'}: ${l.map(([t, u]) => `<a href="${/^http/.test(u) ? u : wiki(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(', ')}${l.some(([, u]) => !/^http/.test(u)) ? CC : ''}</p>`;
  const byArtist = (a) => `<a href="${href('illustratore', a)}">${esc(a)}</a>`, foot = (c) => `${esc(c.set.name)}, ${c.set.date.slice(0, 4)}${own(c) ? ' · <b class="have">ce l’hai</b>' : ''}`;
  const newest = (a, b) => own(b) - own(a) || (a.set.date < b.set.date ? 1 : a.set.date > b.set.date ? -1 : 0);
  const strip = (l) => (l.length ? `<span class="strip" role="img" aria-label="Colori dominanti">${l.map(([c, w]) => `<i style="background:${c};flex:${w.toFixed(3)}"></i>`).join('')}</span>` : '');
  const fan = (l) => `<span class="fan">${l.slice(0, 3).map((c) => pic(c)).join('')}</span>`;
  // elenco lungo: a blocchi, con un pulsante per proseguire
  const long = (id, l, step = 60) => `<div id="${id}">${wall(l.slice(0, step), foot, 'show')}</div>${l.length > step ? `<button class="btn more" data-more="${id}">Mostra altre ${Math.min(step, l.length - step)}</button>` : ''}`;
  const longOn = (id, l, step = 60) => { let n = step; const b = view.querySelector(`[data-more="${id}"]`); if (b) b.onclick = () => { view.querySelector(`#${id} .wall`).insertAdjacentHTML('beforeend', l.slice(n, n + step).map((c) => tile(c, foot(c))).join('')); n += step; if (n >= l.length) b.remove(); else b.textContent = `Mostra altre ${Math.min(step, l.length - n)}`; }; };
  const roomCards = (r) => cat.cards.filter((c) => r.pick(c, { artist }));
  // tre carte da mostrare in copertina: diverse per soggetto, con precedenza a quelle grandi
  const cover = (l) => { const s = new Set(), o = []; for (const c of [...l].sort((a, b) => (b.hp > 0 && /illustration rare/i.test(b.rarity)) - (a.hp > 0 && /illustration rare/i.test(a.rarity)))) { if (!s.has(c.name)) { s.add(c.name); o.push(c); } if (o.length === 3) break; } return o; };
  const serieOf = (s) => (s.serie === 'lc' ? 'Legendary Collection' : s.serieName); // nel catalogo ha lo stesso nome di un'altra serie
  const mine = (l) => { const n = l.filter(own).length; return n ? `, ${n} tue` : ''; };

  /* ---------- indice ---------- */
  const isColor = (k) => (c) => { const p = mu.moods().get(c); return p && k.on(p); };
  function hub() {
    const door = (u, t, d, l) => `<a href="${u}">${fan(cover(l))}<b>${esc(t)}</b><small>${d}</small></a>`;
    const joined = mu.scenes('unita'), tales = mu.scenes('racconto');
    view.innerHTML = `<section><h1>Arte</h1><p class="big">Tecniche, richiami alla pittura, scene divise fra più carte e storie che proseguono</p></section>
      <section><h2>Stanze</h2><div class="arts doors">${ROOMS.map((r) => { const l = roomCards(r); return door(href('stanza', r.id), r.t, plural(l.length, 'carta', 'carte') + mine(l), r.also ? cat.cards.filter((c) => r.also(c, { artist })) : l); }).join('')}</div></section>
      <section><h2>Carte che si parlano</h2><div class="arts doors">${door('#/unite', 'Un quadro, più carte', plural(joined.length, 'illustrazione unita', 'illustrazioni unite'), joined.find((g) => g.cards.length > 2).cards)}${door('#/racconti', 'Racconti a puntate', plural(tales.length, 'racconto', 'racconti'), tales.filter((g) => g.t).at(-3).cards)}</div></section>
      <section><h2>Per colore</h2><p class="mute">Raccolte dal sito in base ai colori dominanti: non è una classificazione ufficiale.</p><div class="arts doors">${COLORS.map((k) => { const l = cat.cards.filter(isColor(k)); return door(href('colore', k.id), k.t, `${k.d} · ${l.length.toLocaleString('it-IT')}`, l); }).join('')}</div></section>
      <section><h2>Epoche</h2><ol class="eras">${eras().map(({ id, name, sets }) => `<li><a href="${href('serie', id)}"><span>${years(sets)}</span><b>${esc(name)}</b><small>${esc(ERAS[id][0])}</small></a></li>`).join('')}</ol></section>`;
  }
  function eras() {
    const m = new Map();
    for (const s of cat.sets) (m.get(s.serie) || m.set(s.serie, { id: s.serie, name: serieOf(s), sets: [] }).get(s.serie)).sets.push(s);
    for (const e of m.values()) e.sets.sort((a, b) => (a.date < b.date ? -1 : 1));
    return [...m.values()].filter((e) => !['mc', 'tk', 'pop', 'misc'].includes(e.id)).sort((a, b) => (start(a) < start(b) ? -1 : 1));
  }
  const start = (e) => (e.sets.find(st.isMain) || e.sets[0]).date;
  const years = (l) => { const k = l.filter(st.isMain), s = (k.length ? k : l), a = s[0].date.slice(0, 4), b = s[s.length - 1].date.slice(0, 4); return a === b ? a : `${a}–${b}`; };

  /* ---------- stanze e colori ---------- */
  function room(id) {
    const r = ROOMS.find((k) => k.id === id);
    if (!r) return lost();
    const l = roomCards(r).sort(newest), who = [...new Set(l.map(artist))].filter(Boolean), i = ROOMS.indexOf(r), near = [ROOMS[i - 1], ROOMS[i + 1]];
    view.innerHTML = `<section class="prose"><p><a href="#/arte">Arte</a></p><h1>${esc(r.t)}</h1>${r.p.map((p) => `<p>${esc(p)}</p>`).join('')}
      ${r.rows ? `<table class="table pairs"><thead><tr><th>Il quadro</th><th>Il Pokémon</th></tr></thead><tbody>${r.rows.map(([a, b, u]) => `<tr><td><a href="${u}" target="_blank" rel="noopener">${esc(a)}</a></td><td>${esc(b)}</td></tr>`).join('')}</tbody></table><p class="mute">Solo Pikachu è diventato una carta da gioco. I quadri si aprono sul sito del museo.</p>` : ''}
      ${who.length < 9 ? `<p>${who.length > 1 ? 'Illustratori' : 'Illustratore'}: ${who.map(byArtist).join(', ')}.</p>` : ''}${src(r.src)}</section>
      <section class="${l.length < 5 ? 'few' : ''}"><h2>${plural(l.length, 'carta', 'carte')}</h2>${r.note ? `<p class="mute">${esc(r.note)}</p>` : ''}${long('rl', l)}</section>${r.also ? `<section><h2>Altre carte degli stessi autori</h2><p class="mute">Non vengono dalla mostra: servono a riconoscere la mano di Kimura, Komiya e sowsow.</p><div class="shelf show">${['Naoyo Kimura', 'Tomokazu Komiya', 'sowsow'].flatMap((a) => cover(artistCards.get(a))).map((c) => tile(c, esc(artist(c)))).join('')}</div></section>` : ''}
      <nav class="hop">${near[0] ? `<a href="${href('stanza', near[0].id)}">← ${esc(near[0].t)}</a>` : '<span></span>'}${near[1] ? `<a href="${href('stanza', near[1].id)}">${esc(near[1].t)} →</a>` : ''}</nav>`;
    longOn('rl', l);
  }
  function color(id) {
    const k = COLORS.find((c) => c.id === id);
    if (!k) return lost();
    const full = (c) => /illustration rare/i.test(c.rarity), l = cat.cards.filter(isColor(k)).sort((a, b) => own(b) - own(a) || full(b) - full(a) || newest(a, b));
    view.innerHTML = `<section class="prose"><p><a href="#/arte">Arte</a></p><h1>${esc(k.t)}</h1><p class="big">${esc(k.d)}</p>${strip(mu.colorsOf(l))}<p>Il sito misura i quattro colori dominanti di ogni illustrazione e mette qui le carte che rientrano in questa gamma. È un accostamento di colori: non dice che la scena sia davvero quella del titolo.</p></section><section><h2>${plural(l.length, 'carta', 'carte')}</h2>${long('rl', l)}</section>`;
    longOn('rl', l);
  }

  /* ---------- scene unite e racconti ---------- */
  const ghost = (g) => `<span class="tile ghost"><span class="pic"><span class="none">${esc(g.n)}<small>${esc(g.s)}</small></span></span></span>`;
  function sceneHtml(g, now) {
    const w = Math.max(...g.rows.map((r) => r.length)), have = g.cards.filter(own).length, all = g.rows.flat().length, set = [...new Set(g.cards.map((c) => c.set))], who = [...new Set(g.cards.map(artist))].filter(Boolean);
    const cell = (c) => (c.id ? `<a class="${own(c) ? '' : 'miss'} ${c === now ? 'now' : ''}" href="${href('carta', c.id)}" title="${esc(c.name)}, ${esc(c.set.name)}">${pic(c)}</a>` : `<span class="hole"><span class="pic"><span class="none">${esc(c.n)}<small>${esc(c.s)}</small></span></span></span>`);
    return `<figure class="scene ${g.k}">${g.k === 'unita' ? `<div class="joined" style="--w:${w}">${g.rows.map((r) => `<div>${r.map(cell).join('')}</div>`).join('')}</div>` : `<div class="tale">${g.rows.flat().map((c) => (c.id ? tile(c, foot(c)) : ghost(c))).join('')}</div>`}
      <figcaption>${g.t ? `<p>${esc(g.t)}</p>` : `<p><b>${[...new Set(g.cards.map((c) => c.name))].slice(0, 9).map(esc).join(', ')}</b></p>`}<small>${who.map(byArtist).join(', ')}${set.length < 3 ? ` · ${set.map((s) => `<a href="${href('espansione', s.id)}">${esc(s.name)}</a>`).join(', ')}` : ''} · ${have ? `ne hai ${have} su ${all}` : plural(all, 'carta', 'carte')}</small></figcaption></figure>`;
  }
  const most = (l) => { const p = (g) => g.cards.filter(own).length / g.rows.flat().length; return [...l].sort((a, b) => p(b) - p(a) || (a.cards[0].set.date < b.cards[0].set.date ? 1 : -1)); };
  function scenePage(kind, h, d) {
    let n = 24; const l = most(mu.scenes(kind));
    view.innerHTML = `<section class="prose"><p><a href="#/arte">Arte</a></p><h1>${h}</h1><p class="big">${d}</p>${src([[kind === 'unita' ? 'Illustrazioni unite' : 'Illustrazioni narrative', kind === 'unita' ? 'Combined illustration (TCG)' : 'Narrative illustration (TCG)']])}</section><div class="scenes ${kind}">${l.slice(0, n).map((g) => sceneHtml(g)).join('')}</div>${l.length > n ? '<button class="btn more" id="ms">Mostra altre</button>' : ''}`;
    const b = view.querySelector('#ms');
    if (b) b.onclick = () => { view.querySelector('.scenes').insertAdjacentHTML('beforeend', l.slice(n, n + 24).map((g) => sceneHtml(g)).join('')); n += 24; if (n >= l.length) b.remove(); };
  }
  const joined = () => scenePage('unita', 'Un quadro, più carte', 'Accostate, queste carte mostrano una sola illustrazione. In grigio quelle che ti mancano; prima vengono i quadri più vicini a essere completi.');
  const tales = () => scenePage('racconto', 'Racconti a puntate', 'La stessa scena riprende in un’altra carta: qualche ora dopo, da un altro punto di vista o a vent’anni di distanza.');
  const scenesIn = (l, h) => (l.length ? `<section><h2>${h}</h2><div class="scenes">${l.map((g) => sceneHtml(g)).join('')}</div></section>` : '');

  /* ---------- serie ed espansioni ---------- */
  function era(id) {
    const sets = cat.sets.filter((s) => s.serie === id).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!sets.length) return lost();
    const cards = sets.flatMap((s) => s.cards), who = new Map(), e = ERAS[id], full = cards.filter((c) => /illustration rare/i.test(c.rarity)), l = eras(), i = l.findIndex((k) => k.id === id), near = [l[i - 1], l[i + 1]];
    for (const c of cards) { const a = artist(c); if (a) (who.get(a) || who.set(a, []).get(a)).push(c); }
    const top = [...who].sort((a, b) => b[1].length - a[1].length), born = top.filter(([a]) => artistCards.get(a).every((c) => c.set.serie === id || c.set.date >= sets[0].date)).length;
    view.innerHTML = `<section class="prose"><p><a href="#/arte">Arte</a></p><h1>${esc(serieOf(sets[0]))}</h1><p class="big">${e ? `${esc(e[0])}, ` : ''}${years(sets)}</p>${e ? `<p>${esc(e[1])}</p>` : ''}${strip(mu.colorsOf(cards))}<p class="mute">${plural(sets.length, 'raccolta', 'raccolte')}, ${plural(cards.length, 'carta', 'carte')} e ${plural(who.size, 'illustratore', 'illustratori')}${born && i > 0 ? `, ${born} mai visti prima` : ''}. La striscia riunisce i colori di tutte le illustrazioni.</p></section>
      ${near.some(Boolean) ? `<nav class="hop">${i > 0 ? `<a href="${href('serie', near[0].id)}">← ${esc(near[0].name)}</a>` : '<span></span>'}${i >= 0 && near[1] ? `<a href="${href('serie', near[1].id)}">${esc(near[1].name)} →</a>` : ''}</nav>` : ''}
      <section><h2>Espansioni</h2><ol class="path">${sets.map((s) => `<li>${setMark(s)}<div><a href="${href('espansione', s.id)}"><b>${esc(s.name)}</b></a> <small>${s.date.slice(0, 4)}, ${s.cards.filter(own).length} di ${s.cards.length}</small>${SETS[s.id] ? `<p>${esc(SETS[s.id])}</p>` : ''}</div></li>`).join('')}</ol></section>
      <section><h2>Chi l’ha illustrata</h2><div class="arts">${top.slice(0, 12).map(([a, cs]) => `<a href="${href('illustratore', a)}">${fan(cover(cs))}<b>${esc(a)}</b><small>${plural(cs.length, 'carta', 'carte')}</small></a>`).join('')}</div></section>
      ${full.length ? `<section><h2>Illustrazioni rare</h2>${long('rl', full.sort(newest), 24)}</section>` : ''}`;
    longOn('rl', full, 24);
  }
  function setExtra(s) {
    const p = mu.setPage(s), t = SETS[s.id];
    return `${t ? `<p class="lede">${esc(t)}</p>` : ''}${p ? `<p class="mute">${p[1] !== s.name ? `In inglese ${esc(p[1])}` : ''}${p[2] ? `${p[1] !== s.name ? ', in' : 'In'} Giappone ${esc(p[2])} <small>(titolo tradotto in inglese)</small>` : ''}</p>` : ''}`;
  }
  const setSource = (s) => { const p = mu.setPage(s); return `<p class="src"><a href="${href('serie', s.serie)}">Tutta la serie ${esc(serieOf(s))}</a>${p ? ` · Fonte del testo: <a href="${wiki(p[0])}" target="_blank" rel="noopener">Bulbapedia</a>${CC}` : ''}</p>`; };
  const setScenes = (s) => scenesIn(most([...new Set(s.cards.flatMap(mu.scenesOf))].filter((g) => g.cards.filter((c) => c.set === s).length > 1)).slice(0, 8), 'Carte che si parlano');

  /* ---------- illustratori ---------- */
  const KIND = [...new Set(Object.values(ARTISTS).flatMap((a) => a[0]))].sort((a, b) => a.localeCompare(b));
  const ui = { who: 'mine', kind: '' };
  function artistList(kind) {
    if (kind) { ui.who = 'all'; ui.kind = KIND.includes(kind) ? kind : ''; }
    const l = [...artistCards].map(([a, cs]) => [a, cs, cs.filter(own)]).filter(([a, , m]) => (ui.kind ? ARTISTS[a] && ARTISTS[a][0].includes(ui.kind) : true) && (ui.who === 'all' || m.length)).sort((a, b) => (ui.who === 'all' ? b[1].length - a[1].length : b[2].length - a[2].length) || a[0].localeCompare(b[0]));
    const got = [...artistCards.values()].filter((cs) => cs.some(own)).length, shown = l.slice(0, 120);
    view.innerHTML = `<section><h1>Illustratori</h1><p class="big">Nella tua collezione ce ne sono ${got}, su ${artistCards.size} del catalogo</p>
      <div class="filters"><span class="seg"><button data-w="mine" aria-pressed="${ui.who === 'mine'}">Con carte tue</button><button data-w="all" aria-pressed="${ui.who === 'all'}">Tutti</button></span><label class="pickr">Tecnica <select id="kind"><option value="">qualsiasi</option>${KIND.map((k) => `<option ${k === ui.kind ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label></div>
      ${ui.kind ? '<p class="mute">La tecnica è indicata solo per gli illustratori con una scheda scritta.</p>' : ''}
      <div class="arts">${shown.map(([a, cs, m]) => `<a href="${href('illustratore', a)}">${fan(m.length ? byValue(m) : cover(cs))}<b>${esc(a)}</b><small>${ui.who === 'all' ? `${plural(cs.length, 'carta', 'carte')}${m.length ? `, ${m.length} tue` : ''}` : plural(m.length, 'carta', 'carte')}</small></a>`).join('') || '<p class="mute">Nessuno con questi filtri.</p>'}</div>${l.length > shown.length ? `<p class="mute">I primi ${shown.length} su ${l.length}: gli altri si trovano con la ricerca in alto.</p>` : ''}</section>`;
    view.querySelectorAll('[data-w]').forEach((b) => { b.onclick = () => { ui.who = b.dataset.w; artistList(); }; });
    view.querySelector('#kind').onchange = (e) => { ui.kind = e.target.value; if (ui.kind) ui.who = 'all'; artistList(); };
  }
  const word = (v, hi, lo) => (v < 0.15 ? `fra i ${hi}` : v > 0.85 ? `fra i ${lo}` : '');
  function oneArtist(a) {
    const all = artistCards.get(a);
    if (!all) return lost();
    const k = mu.career(all, st.isMain, dex), have = all.filter(own), rest = all.filter((c) => !own(c)).sort(newest), bio = ARTISTS[a], page = mu.artistPage(a), pos = mu.standing(a, artistCards), max = Math.max(...k.years.map((y) => y[1]));
    const tone = pos ? [word(pos.light, 'più luminosi', 'più scuri'), word(pos.vivid, 'più accesi', 'più tenui')].filter(Boolean) : [], best = cover(all), scenes = [...new Set(all.flatMap(mu.scenesOf))], yr = (c) => c.set.date.slice(0, 4), edge = (c) => { const n = k.sets.get(c.set); return `<a href="${href('espansione', c.set.id)}">${esc(c.set.name)}</a> (${yr(c)}, ${n > 1 ? plural(n, 'carta', 'carte') : `<a href="${href('carta', c.id)}">${esc(c.name)}</a>`})`; }, sp = k.pokemon.filter(([n, q]) => q > 1 && dexData.species[n]).slice(0, 8);
    view.innerHTML = `<section class="artist"><div><p><a href="#/illustratori">Illustratori</a></p><h1>${esc(a)}</h1>${page && page[1] ? `<p class="big" lang="ja">${esc(page[1])}</p>` : ''}
        ${bio ? `<p class="tags">${bio[0].map((t) => `<a href="${href('illustratori', t)}">${esc(t)}</a>`).join('')}</p><p class="lede">${esc(bio[1])}</p>` : ''}
        <p>${plural(all.length, 'carta', 'carte')} nel catalogo, ne hai ${have.length}. ${k.first.set === k.last.set ? `Compare in <a href="${href('espansione', k.first.set.id)}">${esc(k.first.set.name)}</a> (${yr(k.first)}).` : `Nel catalogo comincia con ${edge(k.first)} e arriva a ${edge(k.last)}.`}</p>
        ${page ? src([['Bulbapedia', page[0]]]) : ''}</div><div class="trio">${best.map((c) => `<a href="${href('carta', c.id)}" title="${esc(c.name)}">${pic(c, 'high')}</a>`).join('')}</div></section>
      <div class="cols two"><section><h2>Carriera</h2>${k.years.length > 1 ? `<div class="hist" role="img" aria-label="Carte per anno: ${k.years.filter((y) => y[1]).map(([y, n]) => `${y}, ${n}`).join('; ')}">${k.years.map(([y, n]) => `<span title="${y}: ${plural(n, 'carta', 'carte')}"><i style="height:${n ? Math.max(3, (n / max) * 100) : 0}%"></i></span>`).join('')}</div><p class="axis"><span>${k.years[0][0]}</span><span>massimo ${plural(max, 'carta', 'carte')} nel ${k.years.find((y) => y[1] === max)[0]}</span><span>${k.years.at(-1)[0]}</span></p><p class="mute">Carte per anno di uscita, senza promo e raccolte speciali.</p>` : `<p>Tutte le sue carte sono del ${k.years[0][0]}.</p>`}</section>
      <section><h2>I suoi colori</h2>${strip(mu.colorsOf(all))}<p class="mute">I toni dominanti delle sue illustrazioni, riuniti per tinta.${tone.length ? ` Per i colori è ${tone.join(' e ')} dei ${pos.of} illustratori con almeno 40 carte.` : ''}</p></section></div>
      ${sp.length ? `<section><h2>I Pokémon che ha disegnato di più</h2><div class="fam">${sp.map(([n, q]) => `<a href="${href('pokemon', n)}"><img loading="lazy" alt="" src="${x.artwork(dexData.species[n].b[0])}"><b>${esc(dexData.species[n].n)}</b><small>${plural(q, 'carta', 'carte')}</small></a>`).join('')}</div></section>` : ''}
      ${have.length ? `<section><h2>Nella tua collezione</h2>${wall(byValue(have))}</section>` : ''}${scenesIn(most(scenes).slice(0, 6), 'Le sue scene e i suoi racconti')}
      ${rest.length ? `<section><h2>${have.length ? 'Le altre opere' : 'Le opere'}</h2>${long('rl', rest)}</section>` : ''}`;
    longOn('rl', rest);
  }

  /* ---------- classi trasversali ---------- */
  const pct = (l) => { const n = l.filter(own).length; return `<small>${n ? `Ne hai ${n} su ${l.length.toLocaleString('it-IT')}` : `${plural(l.length, 'carta', 'carte')}, nessuna tua`}</small>${x.bar(n, l.length)}`; };
  function kinds() {
    const mine = cl.KEYS.filter((k) => cl.cards(k).some(own)).length;
    view.innerHTML = `<section><h1>Classi</h1><p class="big">Gruppi di carte che attraversano le espansioni. Ne tocchi ${mine} su ${cl.KEYS.length}; una carta può appartenere a più di una.</p></section>
      ${cl.GROUPS.map(([g, o]) => `<section><h2>${esc(g)}</h2><div class="arts doors">${Object.keys(o).map((k) => { const l = cl.cards(k), m = l.filter(own); return `<a href="${href('classe', k)}">${fan(m.length > 2 ? byValue(m) : cover(l.filter((c) => !c.reprint)))}<b>${esc(o[k][0])}</b>${pct(l)}</a>`; }).join('')}</div></section>`).join('')}
      ${src([['Elenchi delle espansioni', 'List of Pokémon Trading Card Game expansions'], ['Pokémon cromatici', 'Shiny Pokémon']])}`;
  }
  const kui = { show: 'all', serie: '', n: 60 };
  function kind(k, keep) {
    const f = cl.INFO[k];
    if (!f) return lost();
    if (!keep) Object.assign(kui, { show: 'all', serie: '', n: 60 });
    const all = cl.cards(k), series = new Map();
    for (const c of all) { const e = series.get(c.set.serie) || series.set(c.set.serie, { name: serieOf(c.set), n: 0 }).get(c.set.serie); e.n++; }
    const l = all.filter((c) => (!kui.serie || c.set.serie === kui.serie) && (kui.show === 'all' || (kui.show === 'own') === own(c))), i = cl.KEYS.indexOf(k), near = [cl.KEYS[i - 1], cl.KEYS[i + 1]], n = all.filter(own).length;
    const with_ = cl.KEYS.filter((q) => q !== k).map((q) => [q, all.filter((c) => cl.has(c, q)).length]).filter(([, m]) => m > 2).sort((a, b) => b[1] - a[1]).slice(0, 6);
    view.innerHTML = `<section class="prose"><p><a href="#/classi">Classi</a></p><h1>${esc(f.name)}</h1><p class="big">Ne hai ${n} su ${all.length.toLocaleString('it-IT')}</p>${x.bar(n, all.length)}<p>${esc(f.text)}</p>${with_.length ? `<p class="mute">Si incrociano con ${with_.map(([q, m]) => `<a href="${href('classe', q)}">${esc(cl.INFO[q].name)}</a> (${m})`).join(', ')}.</p>` : ''}</section>
      <section><div class="filters"><span class="seg">${[['all', 'Tutte'], ['own', 'Possedute'], ['miss', 'Mancanti']].map(([q, t]) => `<button data-s="${q}" aria-pressed="${kui.show === q}">${t}</button>`).join('')}</span>${series.size > 1 ? `<label class="pickr"><span class="sr">Serie</span><select id="serie"><option value="">Ogni serie</option>${[...series].map(([q, e]) => `<option value="${q}" ${kui.serie === q ? 'selected' : ''}>${esc(e.name)} (${e.n})</option>`).join('')}</select></label>` : ''}</div>
      ${l.length ? wall(l.slice(0, kui.n), (c) => `${esc(c.set.name)} · ${esc(cat.printed(c))}`) : `<p class="mute">${kui.show === 'miss' ? 'Non te ne manca nessuna.' : 'Ancora nessuna fra le tue.'}</p>`}${l.length > kui.n ? `<button class="btn more" id="mk">Mostra altre ${Math.min(120, l.length - kui.n)}</button>` : ''}</section>
      <nav class="hop">${near[0] ? `<a href="${href('classe', near[0])}">← ${esc(cl.INFO[near[0]].name)}</a>` : '<span></span>'}${near[1] ? `<a href="${href('classe', near[1])}">${esc(cl.INFO[near[1]].name)} →</a>` : ''}</nav>`;
    const again = (o) => { Object.assign(kui, o); const y = scrollY; kind(k, true); scrollTo(0, y); };
    view.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => again({ show: b.dataset.s, n: 60 }); });
    if (view.querySelector('#serie')) view.querySelector('#serie').onchange = (e) => again({ serie: e.target.value, n: 60 });
    if (view.querySelector('#mk')) view.querySelector('#mk').onclick = () => again({ n: kui.n + 120 });
  }

  /* ---------- aggiunte a carta e Pokémon ---------- */
  const cardScenes = (c) => { const g = mu.scenesOf(c); return g.length ? `<section><h2>${g[0].k === 'unita' ? 'Fa parte di un quadro più grande' : 'La storia continua'}</h2><div class="scenes">${g.map((k) => sceneHtml(k, c)).join('')}</div></section>` : ''; };
  const cardExtra = (c) => {
    const p = mu.palette(c), l = p.length ? mu.alike(c, 10) : [], r = ROOMS.filter((k) => k.id !== 'illustrazioni-rare' && k.pick(c, { artist }));
    return `${r.length ? `<p class="also">Nelle stanze d’arte: ${r.map((k) => `<a href="${href('stanza', k.id)}">${esc(k.t)}</a>`).join(', ')}</p>` : ''}
      ${l.length ? `<section><h2>Stessi colori</h2>${strip(p)}<p class="mute">Carte con una tavolozza vicina a questa, trovate dal sito.</p><div class="shelf show">${l.map((k) => tile(k, artist(k) ? esc(artist(k)) : '')).join('')}</div></section>` : ''}`;
  };
  const pokemonExtra = (n) => {
    const all = dexCards.get(+n) || [], l = mu.through(all, st.isMain), who = new Map();
    for (const c of all) { const a = artist(c); if (a) who.set(a, (who.get(a) || 0) + 1); }
    const top = [...who].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return l.length > 1 ? `<section><h2>Nel tempo</h2><p class="mute">Una carta per ogni epoca. ${who.size > 1 ? `Lo hanno disegnato in ${who.size}: più spesso ${top.map(([a, q]) => `${byArtist(a)} (${q})`).join(', ')}.` : ''}</p><div class="shelf show">${l.map((c) => tile(c, `<b class="yr">${c.set.date.slice(0, 4)}</b> ${esc(artist(c))}`)).join('')}</div></section>` : '';
  };
  const search = (has) => [...cl.KEYS.filter((k) => has(cl.INFO[k].name)).map((k) => [href('classe', k), cl.INFO[k].name, 'Classe']), ...ROOMS.filter((r) => has(r.t)).map((r) => [href('stanza', r.id), r.t, 'Stanza d’arte']), ...COLORS.filter((k) => has(k.t)).map((k) => [href('colore', k.id), k.t, 'Per colore']), ...eras().filter((e) => has(e.name)).map((e) => [href('serie', e.id), e.name, 'Serie']), ...KIND.filter(has).map((k) => [href('illustratori', k), k, 'Tecnica'])].slice(0, 5);
  return { pages: { arte: hub, stanza: room, colore: color, unite: joined, racconti: tales, serie: era, illustratori: artistList, illustratore: oneArtist, classi: kinds, classe: (k) => kind(k) }, setExtra, setSource, setScenes, cardScenes, cardExtra, pokemonExtra, search };
}
