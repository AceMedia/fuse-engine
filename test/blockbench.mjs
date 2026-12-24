// Checks for the Blockbench reader that need no browser: our example robot, turns, and broken files.
import fs from 'fs'; import path from 'path'; const here = path.dirname(new URL(import.meta.url).pathname), src = path.join(here, '../src');
globalThis.createImageBitmap = async b => ({ width: 64, height: 64, bytes: b.size });   // Node cannot open pictures; the reader only passes them on
const code = fs.readdirSync(src).filter(f => /^(10|20|25|26|27)/.test(f)).sort().map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
const { readModel } = new Function(code + '\nreturn { readModel };')();
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, x); if (!v) bad++; };
const raw = fs.readFileSync(path.join(here, '../examples/tiny-robot.bbmodel')), m = await readModel(new Uint8Array(raw), { name: 'tiny-robot.bbmodel' });
ok('example robot opens', m.format === 'blockbench' && m.blockbench.cubes === 9 && m.blockbench.meshes === 1 && m.blockbench.faces === 55, JSON.stringify(m.blockbench));
ok('its picture comes from inside the file, drawn sharp', m.pictures.length === 1 && m.pictures[0].bitmap.bytes > 200 && m.materials[0].tex.colour.nearest === true && m.materials[0].alphaMode === 'MASK');
ok('the hidden part and the marker are left out', m.warnings.some(w => /1 helper piece /.test(w)) && m.meshes.length === 1, m.warnings.join(' | '));
const p = m.meshes[0].prims[0]; let lo = [9, 9, 9], hi = [-9, -9, -9], uvBad = 0; for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.pos[i + k]); hi[k] = Math.max(hi[k], p.pos[i + k]); } for (const v of p.uv) if (!(v >= 0 && v <= 1)) uvBad++;
ok('sixteen units to the metre', Math.abs(hi[1] - 33.25 / 16) < 1e-4 && Math.abs(lo[1]) < 1e-6, `${lo[1].toFixed(3)} to ${hi[1].toFixed(3)} m tall`); ok('picture places are inside the picture', uvBad === 0);
// a plain box: every face must look outwards, and each side must carry the right part of the picture
const box = { meta: { format_version: '4.10' }, resolution: { width: 16, height: 16 }, elements: [{ type: 'cube', uuid: 'a', from: [0, 0, 0], to: [16, 16, 16], faces: Object.fromEntries(['north', 'south', 'east', 'west', 'up', 'down'].map(s => [s, { uv: [0, 0, 16, 16] }])) }], outliner: ['a'], textures: [] };
const open = async j => readModel(new TextEncoder().encode(JSON.stringify(j)), { name: 'x.bbmodel' }), b = (await open(box)).meshes[0].prims[0]; let out = 0, tops = 0;
for (let t = 0; t < b.idx.length; t += 3) { const [i, j, k] = [0, 1, 2].map(q => b.idx[t + q] * 3), u = [0, 1, 2].map(q => b.pos[j + q] - b.pos[i + q]), v = [0, 1, 2].map(q => b.pos[k + q] - b.pos[i + q]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], c = [0, 1, 2].map(q => (b.pos[i + q] + b.pos[j + q] + b.pos[k + q]) / 3 - .5); if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] > 0 && n[0] * b.nrm[i] + n[1] * b.nrm[i + 1] + n[2] * b.nrm[i + 2] > 0) out++; }
for (let i = 0; i < b.pos.length / 3; i++) if (Math.abs(b.nrm[i * 3 + 1]) < .5 && (b.pos[i * 3 + 1] > .5) === (b.uv[i * 2 + 1] < .5)) tops++;   // on the four walls, the top of the picture is at the top
ok('a box has 12 triangles, all looking outwards', b.idx.length === 36 && out === 12, out + ' of 12'); ok('pictures are the right way up on the walls', tops === 16, tops + ' of 16');
// turns: a quarter turn about Z round the corner takes the box from the right of the pivot to above it; a group turn is added on top
const spun = JSON.parse(JSON.stringify(box)); Object.assign(spun.elements[0], { from: [0, 0, 0], to: [16, 2, 2], origin: [0, 0, 0], rotation: [0, 0, 90] }); const s = (await open(spun)).meshes[0].prims[0], ext = q => { const r = [[9, -9], [9, -9], [9, -9]]; for (let i = 0; i < q.pos.length; i += 3) for (let k = 0; k < 3; k++) { r[k][0] = Math.min(r[k][0], q.pos[i + k]); r[k][1] = Math.max(r[k][1], q.pos[i + k]); } return r.flat().map(v => +v.toFixed(3)).join(','); };
ok('a piece turns about its own pivot', ext(s) === '-0.125,0,0,1,0,0.125', ext(s));
spun.outliner = [{ name: 'g', uuid: 'g', origin: [0, 0, 0], rotation: [0, 0, 90], children: ['a'] }]; ok('a group turn is added on top', ext((await open(spun)).meshes[0].prims[0]) === '-1,0,-0.125,0,0,0.125', ext((await open(spun)).meshes[0].prims[0]));
ok('a file is known by what is in it, whatever its name', (await readModel(new Uint8Array(raw), { name: 'thing.json' })).format === 'blockbench');
for (const [n, d] of [['cut short', new Uint8Array(raw.subarray(0, 900))], ['empty of shapes', new TextEncoder().encode('{"meta":{"format_version":"4.10"},"elements":[]}')], ['wrong', new TextEncoder().encode('{"meta":{"format_version":"4.10"},"elements":7}')]]) { let said = ''; try { await readModel(d, { name: 'x.bbmodel' }); } catch (e) { said = e.message; } ok('a ' + n + ' file gives a plain message', said.length > 10 && !/undefined|TypeError|RangeError|Unexpected|JSON/.test(said), said); }
process.exit(bad ? 1 : 0);
