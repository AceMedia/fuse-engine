// Checks for how much Rendered asks of the card at a time, with a clock and a card that are made up. No browser.
import fs from 'fs'; import path from 'path'; const src = path.join(path.dirname(new URL(import.meta.url).pathname), '../src'), c = {}; let clock = 1000; const time = { now: () => clock };
new Function('globalThis', 'performance', fs.readdirSync(src).filter(f => /^\d.*\.js$/.test(f)).sort().map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n') + ';globalThis.X={Engine}')(c, time); const { Engine } = c.X;
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, x); if (!v) bad++; };
// a card that takes `each` ms for a look at a dot, on a page where any answer takes `lag` ms to come
const card = (lag, each, w = 800, h = 600) => {
  let owed = 0; const T = { n: 0, row: 0, w, h }, e = Object.assign(Object.create(Engine.prototype), { ears: {}, canvas: { width: w, height: h }, scene2d: { cell: 1 }, n: 0, lag0: lag, each, g: { done: async () => { clock += e.lag0 + owed; owed = 0; }, calm: async () => { } }, traceSet: () => T, clearTrace: () => { T.n = T.row = 0; }, develop() { }, groundOver() { }, present() { } });
  e.traceRows = (T, s, spp, rows, vw, vh) => { const did = Math.min(rows, vh - T.row); e.did = did * vw * spp; owed += e.did * e.each; T.row += did; if (T.row < vh) return false; T.row = 0; T.n += spp; return true; };
  // the work in each of the last steps, in ms, without the wait
  e.run = async (steps, moving = false) => { const all = []; for (let i = 0; i < steps; i++) { if (moving) { e.moved = clock; e.n = 0; } await e.stepTrace({ prog: { trace: 'trace', full: true }, options: { samples: 1e9 } }, w, h, clock); all.push({ work: e.did * e.each, wide: T.vw }); } return all; }; return e;
}, mean = a => a.reduce((s, x) => s + x.work, 0) / a.length, most = a => Math.max(...a.map(x => x.work)), f = v => v.toFixed(1) + ' ms';

for (const [name, lag] of [['a quiet page', 2], ['a page that is slow to answer', 40]]) {
  const e = card(lag, 2e-5), first = await e.run(400), late = (await e.run(400)).slice(-200); ok(`on ${name} each step is worth about 22 ms of the card`, mean(late) > 13 && mean(late) < 27, f(mean(late))); ok('and it does not creep up', most(late) < 34 && mean(late) < mean(first.slice(-200)) * 1.25, f(most(late)));
  const go = (await e.run(120, true)).slice(-80); ok('while the view moves it is about 14', mean(go) > 7 && mean(go) < 19 && most(go) < 26, `${f(mean(go))}, most ${f(most(go))}`); ok('and the size of the picture does not jump about', new Set(go.map(x => x.wide)).size <= 2, [...new Set(go.map(x => x.wide))].join());
}
{ const e = card(2, .05), slow = await e.run(1200); ok('a card that cannot do one row in time is given one row, for as long as it takes', slow.at(-1).work === 800 * .05 && Number.isFinite(e.cost) && e.cost < .2, 'cost ' + e.cost); e.each = 2e-5; const back = await e.run(40); ok('and is soon given more when it can', mean(back.slice(-10)) > 10, f(mean(back.slice(-10)))); }
{ const e = card(2, 1e-9); await e.run(2000); ok('a scene that costs nothing does not make the next one be asked for blindly', e.cost > 1e-7, 'cost ' + e.cost.toExponential(1)); e.each = 2e-5; const next = await e.run(30); ok('a dearer scene is brought down in a few steps', next.slice(12).every(x => x.work < 45), next.slice(0, 8).map(x => x.work.toFixed(0)).join()); }
process.exit(bad ? 1 : 0);
