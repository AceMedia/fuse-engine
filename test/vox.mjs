// Checks for the MagicaVoxel reader that need no browser: our example castle, a file with no tree, and broken files.
import fs from 'fs'; import path from 'path'; const here = path.dirname(new URL(import.meta.url).pathname), src = path.join(here, '../src');
const code = fs.readdirSync(src).filter(f => /^(10|20|25|26)/.test(f)).sort().map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
const { readModel } = new Function(code + '\nreturn { readModel };')();
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, x); if (!v) bad++; };
const file = new Uint8Array(fs.readFileSync(path.join(here, '../examples/tiny-castle.vox'))), m = await readModel(file, { name: 'tiny-castle.vox' });
ok('example castle opens', m.format === 'vox' && m.vox.models === 3 && m.vox.blocks > 5000, JSON.stringify(m.vox));
const by = n => m.materials.find(x => x.name === 'Colour ' + n);
ok('water is see-through, lanterns glow, the finial is metal', by(8).alphaMode === 'BLEND' && by(8).colour[3] < 1 && by(9).emission[0] > 1 && by(10).metallic === 1);
let tris = 0, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], wrong = 0; for (const me of m.meshes) { const p = me.prims[0]; tris += p.idx.length / 3; for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.pos[i + k]); hi[k] = Math.max(hi[k], p.pos[i + k]); }
  for (let t = 0; t < p.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map(k => p.idx[t + k] * 3), u = [0, 1, 2].map(k => p.pos[b + k] - p.pos[a + k]), v = [0, 1, 2].map(k => p.pos[c + k] - p.pos[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (n[0] * p.nrm[a] + n[1] * p.nrm[a + 1] + n[2] * p.nrm[a + 2] <= 0) wrong++; } }
ok('flat runs are joined', tris < m.vox.blocks * 2, `${tris} triangles for ${m.vox.blocks} blocks`); ok('every face looks outwards', wrong === 0, wrong + ' wrong');
ok('it stands upright, a tenth of a metre a block', Math.abs(hi[0] - lo[0] - 4.4) < .01 && hi[1] - lo[1] > 3 && hi[1] - lo[1] < 3.6, [0, 1, 2].map(k => (hi[k] - lo[k]).toFixed(2)).join(' by '));
// each tree has one lantern on its side: the plain tree's sits along x from its trunk, the turned copy's a quarter turn round
const glow = m.meshes[m.materials.indexOf(by(9))].prims[0].pos, lamps = []; for (let i = 0; i < glow.length; i += 3) if (Math.abs(glow[i]) > .55 && (Math.abs(glow[i]) < .75 || Math.abs(glow[i]) > 1.05)) lamps.push([glow[i], glow[i + 2]]);
const box = f => { const q = lamps.filter(f); return q.length ? [Math.min(...q.map(v => v[0])), Math.max(...q.map(v => v[0])), Math.min(...q.map(v => v[1])), Math.max(...q.map(v => v[1]))].map(v => +v.toFixed(2)).join(',') : 'none'; };
ok('the plain tree is in its place', box(v => v[0] < 0) === '-0.6,-0.6,-1.8,-1.7', box(v => v[0] < 0)); ok('the turned copy is turned', box(v => v[0] > 0) === '1.1,1.2,-2.1,-2.1', box(v => v[0] > 0));
// an old-style file: one model, no tree, no palette
const u32 = n => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; }, ch = (id, c, k = Buffer.alloc(0)) => Buffer.concat([Buffer.from(id), u32(c.length), u32(k.length), c, k]);
const old = Buffer.concat([Buffer.from('VOX '), u32(150), ch('MAIN', Buffer.alloc(0), Buffer.concat([ch('SIZE', Buffer.concat([u32(2), u32(2), u32(2)])), ch('XYZI', Buffer.concat([u32(8), Buffer.from([0, 0, 0, 5, 1, 0, 0, 5, 0, 1, 0, 5, 1, 1, 0, 5, 0, 0, 1, 5, 1, 0, 1, 5, 0, 1, 1, 5, 1, 1, 1, 5])]))]))]);
const cube = await readModel(new Uint8Array(old), { name: 'cube.vox' }); ok('a plain old file opens as one cube', cube.vox.blocks === 8 && cube.vox.faces === 6 && cube.warnings.length === 1, JSON.stringify(cube.vox));
ok('a file is known by its first bytes, whatever its name', (await readModel(new Uint8Array(old), { name: 'thing.bin' })).format === 'vox');
for (const [n, d] of [['cut short', file.subarray(0, 900)], ['rubbish', Uint8Array.from('VOX ' + 'x'.repeat(300), c => c.charCodeAt(0))], ['empty of blocks', new Uint8Array(Buffer.concat([Buffer.from('VOX '), u32(150), ch('MAIN', Buffer.alloc(0))]))]]) { let said = ''; try { await readModel(d, { name: 'x.vox' }); } catch (e) { said = e.message; } ok('a ' + n + ' file gives a plain message', said.length > 10 && !/undefined|TypeError|RangeError|Invalid/.test(said), said); }
process.exit(bad ? 1 : 0);
