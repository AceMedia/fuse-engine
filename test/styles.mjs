// The stylised mode's looks without a browser: what may be asked for, how big a dot is, and that the look it always had is drawn by the same programs.   node test/styles.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import vm from 'vm';
const up = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), src = fs.readdirSync(path.join(up, 'src')).filter(f => /^\d.*\.js$/.test(f)).sort().map(f => fs.readFileSync(path.join(up, 'src', f), 'utf8')).join('\n');
const E = vm.runInNewContext(`(function () { ${src}\nreturn { FuseEngine, Engine, DEFAULTS, mergeOptions, checkStylised, styleFor, cellOf, styleNumbers, PROGRAMS, STYLES, SHADES }; })()`, { performance, setTimeout, clearTimeout, MessageChannel, console, URL });
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, typeof x === 'string' ? x : JSON.stringify(x)); if (!v) bad++; }, says = d => { try { E.checkStylised(d); return ''; } catch (e) { return e.code + ': ' + e.message; } }, plain = v => JSON.parse(JSON.stringify(v));
const o = E.mergeOptions(E.DEFAULTS, {}), list = opt => plain(E.Engine.prototype.drawsWith.call({ lookFor: () => null, motesFor: () => [], flat: null }, 'stylised', { options: opt }));

ok('the names of the looks', plain(E.FuseEngine.STYLES).join() === 'pixel,cel,handheld,console');
ok('pixel is the one used unless another is asked for', o.stylised.style === 'pixel' && E.styleFor('stylised', {}) === 'pixel' && E.styleFor('preview', o) === null);
ok('and it is drawn by the programs it always was', list(o).join() === 'shade,join,copy,geo,shadow,spec', list(o));
{ const cel = E.mergeOptions(o, { stylised: { style: 'cel', cel: { bands: 4 } } }).stylised; ok('one setting is changed and the rest stay', cel.cel.bands === 4 && cel.cel.line === 2 && cel.rows === 270 && o.stylised.cel.bands === 3); }
for (const s of ['cel', 'handheld', 'console']) { const d = E.STYLES[s]; ok(`${s} has programs of its own`, d.join !== 'join' && [d.shade, d.geo, d.join].every(n => E.PROGRAMS[n]) && list(E.mergeOptions(o, { stylised: { style: s } })).includes(d.join)); }

ok('good settings are taken', !says({ style: 'cel', cel: { bands: 2, soft: .3, shadow: 1, line: 0, creases: 0, rim: 1, lineColour: [0, 0, 1] } }) && !says({ handheld: { rows: 160, palette: 'warm', dither: 0 } }) && !says({ handheld: { palette: [[0, 0, 0], [.3, .3, .3], [.6, .6, .6], [1, 1, 1]] } }) && !says({ console: { snap: 0, affine: false, fog: 30, fogColour: [1, 1, 1] } }) && !says({ console: { fogColour: null } }));
ok('a look there is not is refused', /style is 'pixel', 'cel', 'handheld' or 'console'/.test(says({ style: 'toon' })), says({ style: 'toon' }));
ok('so is a setting there is not', /cel has no setting called band/.test(says({ cel: { band: 2 } }))); ok('and one that is too big, or no colour', /bands is a number from 2 to 4/.test(says({ cel: { bands: 9 } })) && /lineColour is three numbers/.test(says({ cel: { lineColour: [0, 0, 300] } })) && /palette is green, grey, warm, or four colours/.test(says({ handheld: { palette: 'pink' } })));

const cell = (s, w, h) => E.cellOf(s, o, w, h); ok('pixel goes by the height, as before', cell('pixel', 1920, 1080) === 4 && cell('pixel', 400, 800) === 3);
ok('handheld has about 144 dots on the short side, whichever that is', [[1280, 720], [720, 1280], [390, 700], [2000, 1100]].every(([w, h]) => Math.abs(Math.min(w, h) / cell('handheld', w, h) - 144) < 30));
ok('console about 240', [[1280, 720], [720, 1280], [800, 480]].every(([w, h]) => Math.abs(Math.min(w, h) / cell('console', w, h) - 240) < 45)); ok('cel is drawn at the full size', cell('cel', 1920, 1080) === 1);
{ const pen = (w, h) => E.styleNumbers('cel', o, w, h).join.uPen[0]; ok('the pen is as wide for the size of the picture at any size', Math.abs(pen(2560, 1440) / 1440 - pen(1280, 720) / 720) < 1e-9 && pen(200, 100) === 1); }
ok('every set of shades has four, dark to light', Object.values(E.SHADES).every(p => p.length === 4 && p.every((c, i) => !i || c[0] + c[1] + c[2] > p[i - 1][0] + p[i - 1][1] + p[i - 1][2]))); ok('four shades are twelve numbers', E.styleNumbers('handheld', o, 160, 144).join.uShades.length === 12);
ok('no program has a setting nobody declared', ['celShade', 'celJoin', 'handJoin', 'conShade', 'conGeo', 'conJoin'].every(n => ['uToon', 'uInk', 'uPen', 'uShades', 'uSnap', 'uDots', 'uFog', 'uFogEnd'].every(u => E.PROGRAMS[n].slice(0, 2).every(s => !new RegExp(`\\b${u}\\b`).test(s) || new RegExp(`uniform [^;]*\\b${u}\\b`).test(s)))));
ok('the new cel settings are taken, and off unless asked for', !says({ style: 'cel', cel: { fade: 26, hull: 2.6, flat: .85, pop: .3 } }) && /flat is a number from 0 to 1/.test(says({ cel: { flat: 2 } })));
process.exit(bad ? 1 : 0);
