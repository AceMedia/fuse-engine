// Writes examples/tiny-castle.vox: a small castle of our own making, in MagicaVoxel's file format, for the demo and the tests.
// Three models set in place by the file's own tree: the castle on its mound, and one tree used twice (once turned round).
//   node examples/make-tiny-castle.mjs
import fs from 'fs'; import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname);
const PAL = [[104, 168, 88], [86, 142, 74], [150, 150, 158], [122, 122, 132], [92, 92, 104], [176, 62, 56], [120, 84, 52], [70, 140, 190], [255, 214, 120], [226, 186, 70], [62, 120, 60], [48, 98, 50], [236, 236, 230], [58, 44, 36]];
const [GRASS, GRASS2, STONE, STONE2, STONE3, ROOF, WOOD, WATER, GLOW, GOLD, LEAF, LEAF2, FLAG, DARK] = PAL.map((_, i) => i + 1);
const grid = (sx, sy, sz) => { const m = new Map(), set = (x, y, z, c) => { if (x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz) c ? m.set(x + sx * (y + sy * z), c) : m.delete(x + sx * (y + sy * z)); };
  return { size: [sx, sy, sz], set, box: (x0, y0, z0, x1, y1, z1, c) => { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, z, c); }, cells: () => [...m].map(([k, c]) => [k % sx, Math.floor(k / sx) % sy, Math.floor(k / sx / sy), c]) }; };

// ---- the castle: 44 by 44, z is up
const C = grid(44, 44, 34);
for (let y = 0; y < 44; y++) for (let x = 0; x < 44; x++) { const r = Math.hypot(x - 21.5, y - 21.5); if (r > 21.6) continue; C.set(x, y, 0, r > 17.5 && r < 20.5 ? WATER : (x + y) % 5 ? GRASS : GRASS2); if (r < 16.5) C.set(x, y, 1, (x * 3 + y) % 7 ? GRASS : GRASS2); if (r < 14.5) C.set(x, y, 2, GRASS); }
C.box(20, 38, 0, 23, 41, 0, WOOD); C.box(20, 35, 1, 23, 38, 1, WOOD); C.box(20, 33, 2, 23, 35, 2, WOOD);                      // the bridge and path
const wall = (x0, y0, x1, y1) => { for (let z = 3; z <= 10; z++) C.box(x0, y0, z, x1, y1, z, (z + x0 + y0) % 3 ? STONE : STONE2); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if ((x + y) % 2 === 0) C.set(x, y, 11, STONE2); };
wall(12, 12, 31, 13); wall(12, 30, 31, 31); wall(12, 12, 13, 31); wall(30, 12, 31, 31);
C.box(20, 30, 3, 23, 31, 8, 0); C.box(20, 30, 9, 23, 31, 9, WOOD); C.box(20, 31, 3, 20, 31, 8, DARK); C.box(23, 31, 3, 23, 31, 8, DARK);    // the gate
const tower = (cx, cy, top, roof) => { for (let z = 3; z <= top; z++) for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const r = Math.hypot(x, y); if (r < 3.6 && (r > 2.2 || z === top)) C.set(cx + x, cy + y, z, (z + x) % 4 ? STONE : STONE3); }
  for (let k = 0; k < 5; k++) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.hypot(x, y) < 4.4 - k * .9) C.set(cx + x, cy + y, top + 1 + k, roof); C.set(cx, cy + 3, top - 3, GLOW); C.set(cx, cy + 3, top - 4, GLOW); };
tower(12, 12, 15, ROOF); tower(31, 12, 15, ROOF); tower(12, 31, 15, ROOF); tower(31, 31, 15, ROOF);
C.box(17, 16, 3, 26, 25, 18, STONE); C.box(18, 17, 4, 25, 24, 18, 0); C.box(17, 16, 19, 26, 25, 19, STONE2);                     // the keep
for (let x = 17; x <= 26; x++) for (let y = 16; y <= 25; y++) if ((x === 17 || x === 26 || y === 16 || y === 25) && (x + y) % 2) C.set(x, y, 20, STONE2);
for (const z of [8, 13]) for (const x of [19, 21, 24]) { C.set(x, 25, z, GLOW); C.set(x, 25, z + 1, GLOW); }
C.box(21, 20, 20, 21, 20, 30, DARK); C.box(22, 20, 27, 26, 20, 30, FLAG); C.box(22, 20, 28, 24, 20, 29, ROOF); C.set(21, 20, 31, GOLD);  // the flag
C.box(20, 25, 3, 23, 25, 7, DARK);

// ---- a tree, 9 by 9
const T = grid(9, 9, 13); T.box(4, 4, 0, 4, 4, 5, WOOD);
for (let z = 4; z <= 12; z++) for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (Math.hypot(x - 4, y - 4, (z - 8) * 1.1) < 4.3 && !(x === 4 && y === 4 && z < 6)) T.set(x, y, z, (x * 5 + y * 3 + z) % 4 ? LEAF : LEAF2);
T.set(8, 4, 8, GLOW);   // one lantern, so a turned copy can be told from a plain one

// ---- the file
const u32 = n => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; }, str = s => Buffer.concat([u32(Buffer.byteLength(s)), Buffer.from(s)]), dict = o => Buffer.concat([u32(Object.keys(o).length), ...Object.entries(o).flatMap(([k, v]) => [str(k), str(String(v))])]);
const chunk = (id, content, kids = Buffer.alloc(0)) => Buffer.concat([Buffer.from(id), u32(content.length), u32(kids.length), content, kids]);
const model = g => { const c = g.cells(); return [chunk('SIZE', Buffer.concat(g.size.map(u32))), chunk('XYZI', Buffer.concat([u32(c.length), Buffer.from(c.flat())]))]; };
const trn = (id, child, frame = {}) => chunk('nTRN', Buffer.concat([u32(id), dict({}), u32(child), u32(-1), u32(0), u32(1), dict(frame)])), shp = (id, m) => chunk('nSHP', Buffer.concat([u32(id), dict({}), u32(1), u32(m), dict({})]));
const rgba = Buffer.alloc(1024, 255); PAL.forEach((c, i) => rgba.set([...c, 255], i * 4)); for (let i = PAL.length; i < 256; i++) rgba.set([75, 75, 75, 255], i * 4);
const matl = (i, o) => chunk('MATL', Buffer.concat([u32(i), dict(o)]));
const kids = Buffer.concat([...model(C), ...model(T),
  trn(0, 1), chunk('nGRP', Buffer.concat([u32(1), dict({}), u32(3), u32(2), u32(4), u32(6)])),
  trn(2, 3, { _t: '0 0 17' }), shp(3, 0),
  trn(4, 5, { _t: '-11 17 8' }), shp(5, 1),
  trn(6, 7, { _t: '12 16 8', _r: 17 }), shp(7, 1),                 // a quarter turn about the upright
  chunk('RGBA', rgba), matl(WATER, { _type: '_glass', _trans: '0.45', _rough: '0.05' }), matl(GLOW, { _type: '_emit', _emit: '0.8', _flux: '1' }), matl(GOLD, { _type: '_metal', _metal: '1', _rough: '0.25' })]);
const file = Buffer.concat([Buffer.from('VOX '), u32(200), chunk('MAIN', Buffer.alloc(0), kids)]);
fs.writeFileSync(path.join(here, 'tiny-castle.vox'), file); console.log('tiny-castle.vox', file.length, 'bytes;', C.cells().length, 'castle blocks,', T.cells().length, 'tree blocks');
