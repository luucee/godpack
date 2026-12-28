// Suoni brevi generati al momento, uno per ogni fase. Su iPhone partono solo dopo un tocco e tacciono con l'interruttore su silenzioso.
let ctx, on = localStorage.getItem('sound') !== '0';
export const enabled = () => on;
export function toggle() { on = !on; localStorage.setItem('sound', on ? '1' : '0'); if (on) { wake(); play('ok'); } return on; }
export function wake() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume();
  } catch (e) { /* audio assente: l'app funziona lo stesso */ }
}
// [nota Hz, inizio s, durata s, volume, forma]
const TUNES = {
  see: [[520, 0, 0.05, 0.05, 'sine']],
  ok: [[784, 0, 0.1, 0.13, 'triangle'], [1175, 0.09, 0.2, 0.15, 'triangle']],
  doubt: [[440, 0, 0.1, 0.09, 'sine'], [440, 0.15, 0.1, 0.09, 'sine']],
  add: [[659, 0, 0.09, 0.13, 'triangle'], [880, 0.08, 0.09, 0.14, 'triangle'], [1319, 0.16, 0.32, 0.16, 'triangle']],
  have: [[523, 0, 0.09, 0.11, 'sine'], [523, 0.13, 0.12, 0.11, 'sine']],
  undo: [[587, 0, 0.09, 0.1, 'sine'], [392, 0.09, 0.16, 0.1, 'sine']],
};
export function play(name) {
  if (!on || !ctx || ctx.state !== 'running') return;
  for (const [f, at, len, vol, type] of TUNES[name] || []) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + len + 0.03);
  }
}
