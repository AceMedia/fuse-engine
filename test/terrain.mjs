// Checks for Fuse Terrain without a browser: the same land each time, no holes, the sea where it was asked for, and flat land whichever way it faces.
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { createRequire } from 'module';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..'), file = path.join(root, 'dist/fuse-terrain.js'), T = createRequire(import.meta.url)(file);
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, typeof x === 'string' ? x : JSON.stringify(x)); if (!v) bad++; }, near = (a, b, e) => Math.abs(a - b) <= e;
const even = (n, f) => { const out = []; for (let i = 0; i < n; i++) { const y = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - y * y); out.push(f(r * Math.cos(i * 2.4), y, r * Math.sin(i * 2.4))); } return out; };
/** Every edge has a triangle on each side, going the other way. */
const closed = ix => { const m = new Map(); for (let t = 0; t < ix.length; t += 3) for (let k = 0; k < 3; k++) { const a = ix[t + k], b = ix[t + (k + 1) % 3]; m.set(a + '_' + b, (m.get(a + '_' + b) || 0) + 1); } return [...m].every(([k, n]) => n === 1 && m.get(k.split('_').reverse().join('_')) === 1); };

// Projects keep the recipe only, so these numbers must never change. A new kind of land is a new preset.
const FIXED = { earth: -.8595, desert: -.8991, ice: .0125, moon: -.5332, lava: 1.7934 }, now = Object.fromEntries(Object.keys(T.PRESETS).map(preset => [preset, +T.create({ preset, seed: 9 }, { round: true, radius: 50 }).height(10, 40, -20).toFixed(4)]));
ok('a seed gives the land it always gave', JSON.stringify(now) === JSON.stringify(FIXED), now);
for (const preset of Object.keys(T.PRESETS)) {
  const w = T.create({ preset, seed: 2 }, { round: true, radius: 200, centre: [5, 6, 7] }), b = w.build({ detail: 24 }), p = b.positions, n = b.normals; let least = 1, off = 0;
  for (let i = 0; i < p.length; i += 3) { const d = [p[i] - 5, p[i + 1] - 6, p[i + 2] - 7], l = Math.hypot(...d); least = Math.min(least, (d[0] * n[i] + d[1] * n[i + 1] + d[2] * n[i + 2]) / l); off = Math.max(off, Math.abs(l - 200 - b.heights[i / 3])); }
  ok(preset + ': one closed skin that faces out', closed(b.indices) && least > 0 && off < 1e-3, { points: p.length / 3, least, off });
  ok(preset + ': its peak is as high as was asked', near(b.high / w.relief, 1, .25), b.high / w.relief); ok(preset + ': its colours are colours', b.colours.every(c => c >= 0 && c <= 1));
  const err = even(500, (x, y, z) => w.height(5 + x, 6 + y, 7 + z, 5) - w.height(5 + x, 6 + y, 7 + z, .5)); ok(preset + ': more detail does not move the land', Math.abs(err.reduce((a, c) => a + c) / 500) < w.relief * .006 && err.every(e => Math.abs(e) < w.relief * .2), Math.max(...err.map(Math.abs)) / w.relief);
}
for (const sea of [.1, .5, .9]) { const w = T.create({ sea, seed: 7 }, { round: true, radius: 9 }), s = even(4000, (x, y, z) => w.height(x, y, z) < 0).filter(Boolean).length / 4000; ok(`a sea over ${sea} of it`, near(s, sea, .03), s); }
{ const w = T.create({ island: true, seed: 3 }, { half: [10, 30], up: [1, 1] }), b = w.build({ detail: 60 }), p = b.positions; let edge = -9, x = 0, z = 0; for (let i = 0; i < p.length; i += 3) { x = Math.max(x, p[i]); z = Math.max(z, p[i + 2]); if (Math.abs(p[i]) > 29.9 || Math.abs(p[i + 2]) > 9.9) edge = Math.max(edge, p[i + 1]); } ok('an island: the sea is all round it', edge < 0 && near(x, 30, 1e-4) && near(z, 10, 1e-4) && b.high > 1, { edge, x, z, high: b.high }); }
for (const axis of [0, 1, 2]) for (const sign of [1, -1]) { const w = T.create({ sea: 0 }, { half: [2, 2], up: [axis, sign] }), b = w.build({ detail: 20 }), s = w.water(); ok(`flat land that faces ${sign > 0 ? '+' : '-'}${'xyz'[axis]}`, b.normals.filter((_, i) => i % 3 === axis).every(v => v * sign > 0) && s === null); }
{ const s = T.settings({ preset: 'cheese', sea: 7, relief: 'x', seed: 2.6, colours: ['red'] }); ok('a wrong recipe is put right', s.preset === 'earth' && s.sea === .95 && s.relief === .08 && s.seed === 3 && s.colours[0] === '#d8c793', s); let no = 0; try { T.create({}, { round: true, radius: 0 }); } catch { no = 1; } ok('no size, no world', no); }
{ const s = T.create({ seed: 4 }, { round: true, radius: 100 }).water({ detail: 16 }); ok('the sea lies on the radius', closed(s.indices) && s.positions.every((v, i, p) => i % 3 || near(Math.hypot(p[i], p[i + 1], p[i + 2]), 100, 1e-3))); ok('lava glows', T.create({ preset: 'lava' }, { round: true, radius: 1 }).water().glows); }
{ const t = performance.now(); T.create({ seed: 5 }, { round: true, radius: 500 }).build({ detail: 128 }); const ms = performance.now() - t; ok('a hundred thousand points in good time', ms < 4000, ms.toFixed() + ' ms'); const size = zlib.gzipSync(fs.readFileSync(file), { level: 9 }).length; ok('it keeps to 8 KB', size <= 8 * 1024, (size / 1024).toFixed(1) + ' KB'); }
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
