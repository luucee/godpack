// Testo della carta (attacchi, abilità, debolezze) dai dati di TCGdex.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const TINT = { Erba: '#3f8f4f', Fuoco: '#c8502b', Acqua: '#2f7fc4', Lampo: '#c79a10', Psico: '#8a4f9e', Lotta: '#a9592f', Oscurità: '#2f4a55', Metallo: '#6d7b86', Folletto: '#c25a86', Drago: '#8b7a2a', Incolore: '#7c7a74' };
const EN = { Grass: 'Erba', Fire: 'Fuoco', Water: 'Acqua', Lightning: 'Lampo', Psychic: 'Psico', Fighting: 'Lotta', Darkness: 'Oscurità', Metal: 'Metallo', Fairy: 'Folletto', Dragon: 'Drago', Colorless: 'Incolore' };
export const ty = (t) => EN[t] || t;
const cost = (l) => (l || []).map((t) => `<i class="en" style="background:${TINT[ty(t)] || '#777'}" title="${esc(ty(t))}">${esc(ty(t)[0])}</i>`).join('');
const KIND = { Ability: 'Abilità', 'Ancient Trait': 'Antico Tratto' };
export function rules(d) {
  const row = (t, l) => (l && l.length ? `<div><dt>${t}</dt><dd>${l.map((x) => `${esc(ty(x.type))} ${esc(x.value || '')}`).join(', ')}</dd></div>` : '');
  return `${d.english ? '<p class="mute">Nella fonte manca il testo italiano: eccolo in inglese.</p>' : ''}${(d.abilities || []).map((a) => `<div class="move"><h3>${esc(a.name || '')} <small>${esc(KIND[a.type] || a.type || 'Abilità')}</small></h3><p>${esc(a.effect || '')}</p></div>`).join('')}${(d.attacks || []).map((a) => `<div class="move"><h3>${cost(a.cost)}${esc(a.name || '')}${a.damage ? `<b>${esc(a.damage)}</b>` : ''}</h3>${a.effect ? `<p>${esc(a.effect)}</p>` : ''}</div>`).join('')}${d.effect ? `<p>${esc(d.effect)}</p>` : ''}${d.description ? `<p class="mute">${esc(d.description)}</p>` : ''}
    <dl class="facts">${d.hp ? `<div><dt>PS</dt><dd>${d.hp}</dd></div>` : ''}${d.types ? `<div><dt>Tipo</dt><dd>${d.types.map((t) => esc(ty(t))).join(', ')}</dd></div>` : ''}${d.stage ? `<div><dt>Fase</dt><dd>${esc(d.stage)}${d.evolveFrom ? `, da ${esc(d.evolveFrom)}` : ''}</dd></div>` : ''}${row('Debolezza', d.weaknesses)}${row('Resistenza', d.resistances)}${d.retreat != null ? `<div><dt>Ritirata</dt><dd>${d.retreat}</dd></div>` : ''}</dl>`;
}
