// Writes examples/tiny-robot.bbmodel: a small tin robot of our own making, in Blockbench's file format, for the demo and
// the tests. Its one picture is drawn here, pixel by pixel, and kept inside the file.
//   node examples/make-tiny-robot.mjs
import fs from 'fs'; import zlib from 'zlib'; import path from 'path'; import crypto from 'crypto';
const here = path.dirname(new URL(import.meta.url).pathname), W = 64, H = 64, px = Buffer.alloc(W * H * 4);
const dot = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) px.set(c, (x + y * W) * 4); }, fill = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, c); };
const TEAL = [96, 193, 200, 255], TEAL2 = [70, 150, 160, 255], STEEL = [150, 158, 170, 255], STEEL2 = [112, 120, 134, 255], DARK = [38, 42, 50, 255], AMBER = [255, 190, 90, 255], RED = [214, 82, 70, 255], WHITE = [236, 240, 240, 255];
const panel = (x, y, w, h, a, b) => { fill(x, y, w, h, a); fill(x, y + h - 1, w, 1, b); fill(x + w - 1, y, 1, h, b); for (const [i, j] of [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]) dot(x + i, y + j, b); };
panel(0, 0, 16, 16, TEAL, TEAL2); fill(3, 5, 4, 4, DARK); fill(9, 5, 4, 4, DARK); fill(4, 6, 2, 2, AMBER); fill(10, 6, 2, 2, AMBER); fill(4, 11, 8, 2, DARK); for (let i = 0; i < 4; i++) dot(5 + i * 2, 11, WHITE);   // the face
panel(16, 0, 16, 16, TEAL, TEAL2);                                                                                                  // head sides
panel(32, 0, 16, 16, TEAL2, DARK); fill(38, 6, 4, 4, STEEL);                                                                       // head top
panel(0, 16, 20, 20, STEEL, STEEL2); fill(4, 20, 12, 7, DARK); fill(5, 21, 3, 2, RED); fill(9, 21, 3, 2, AMBER); fill(5, 24, 10, 1, TEAL); fill(4, 30, 12, 2, STEEL2);   // chest
panel(20, 16, 20, 20, STEEL, STEEL2); for (let i = 0; i < 4; i++) fill(24, 20 + i * 4, 12, 1, STEEL2);                             // body sides and back
panel(40, 16, 8, 20, TEAL2, DARK); fill(42, 30, 4, 4, STEEL);                                                                      // arms and legs
fill(48, 0, 16, 16, [0, 0, 0, 0]); for (let j = 0; j < 16; j++) for (let i = 0; i <= j; i++) dot(48 + i, j, (i + j) % 4 < 2 ? RED : WHITE);  // the pennant: see-through but for a triangle
fill(48, 16, 8, 8, AMBER); fill(56, 16, 8, 8, DARK);
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; }, chunk = (t, d) => { const l = Buffer.alloc(4), e = Buffer.alloc(4), b = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([l, b, e]); };
const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head.set([8, 6, 0, 0, 0], 8); const rows = Buffer.alloc(H * (W * 4 + 1)); for (let y = 0; y < H; y++) px.copy(rows, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);

let n = 0; const id = () => { const h = crypto.createHash('sha1').update('tiny-robot-' + n++).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`; };
const F = (u, v, w, h, r) => ({ uv: [u, v, u + w, v + h], texture: 0, ...(r ? { rotation: r } : {}) });
const cube = (name, from, to, faces, more = {}) => ({ name, type: 'cube', uuid: id(), from, to, origin: more.origin || [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], rotation: more.rotation || [0, 0, 0], inflate: more.inflate || 0, color: more.color || 0, faces });
const all = (front, side, top) => ({ north: side, south: front, east: side, west: side, up: top, down: top });
const limb = F(40, 16, 8, 20), headC = cube('head', [-4, 18, -4], [4, 26, 4], { south: F(0, 0, 16, 16), north: F(16, 0, 16, 16), east: F(16, 0, 16, 16), west: F(16, 0, 16, 16), up: F(32, 0, 16, 16), down: F(32, 0, 16, 16) });
const body = cube('body', [-5, 7, -3], [5, 17, 3], all(F(0, 16, 20, 20), F(20, 16, 20, 20), F(20, 16, 20, 20))), neck = cube('neck', [-2, 17, -2], [2, 18, 2], all(F(56, 16, 8, 8), F(56, 16, 8, 8), F(56, 16, 8, 8)));
const armL = cube('left arm', [5, 8, -1.5], [8, 17, 1.5], all(limb, limb, F(42, 30, 4, 4)), { origin: [6.5, 16, 0], rotation: [0, 0, 22.5] }), armR = cube('right arm', [-8, 8, -1.5], [-5, 17, 1.5], all(limb, limb, F(42, 30, 4, 4)), { origin: [-6.5, 16, 0], rotation: [-45, 0, 0] });
const legL = cube('left leg', [1, 0, -2], [4, 7, 2], all(limb, limb, F(56, 16, 8, 8))), legR = cube('right leg', [-4, 0, -2], [-1, 7, 2], all(limb, limb, F(56, 16, 8, 8)));
const mast = cube('aerial', [-.5, 26, -.5], [.5, 31, .5], all(F(56, 16, 8, 8), F(56, 16, 8, 8), F(48, 16, 8, 8))), bulb = cube('bulb', [-1, 31, -1], [1, 33, 1], all(F(48, 16, 8, 8), F(48, 16, 8, 8), F(48, 16, 8, 8)), { inflate: .25 });
const pennant = { name: 'pennant', type: 'mesh', uuid: id(), origin: [.5, 28, 0], rotation: [0, 0, 0], color: 3, vertices: { a: [0, 2, 0], b: [0, -2, 0], c: [5, -2, 0] }, faces: { f: { vertices: ['a', 'b', 'c'], uv: { a: [48, 0], b: [48, 16], c: [64, 16] }, texture: 0 } } };
const spare = cube('spare part (hidden)', [10, 0, 10], [12, 2, 12], all(limb, limb, limb)); spare.visibility = false; const mark = { name: 'hand marker', type: 'locator', uuid: id(), position: [6.5, 8, 0] };
const model = { meta: { format_version: '4.10', model_format: 'free', box_uv: false }, name: 'tiny-robot', resolution: { width: W, height: H }, elements: [headC, neck, mast, bulb, pennant, body, armL, armR, legL, legR, spare, mark],
  outliner: [{ name: 'robot', uuid: id(), origin: [0, 0, 0], rotation: [0, 0, 0], children: [
    { name: 'head', uuid: id(), origin: [0, 18, 0], rotation: [0, -22.5, 0], children: [headC.uuid, mast.uuid, bulb.uuid, pennant.uuid] }, neck.uuid, body.uuid, armL.uuid, armR.uuid, legL.uuid, legR.uuid, spare.uuid, mark.uuid] }],
  textures: [{ name: 'tiny-robot.png', uuid: id(), uv_width: W, uv_height: H, source: 'data:image/png;base64,' + png.toString('base64') }], animations: [] };
fs.writeFileSync(path.join(here, 'tiny-robot.bbmodel'), JSON.stringify(model)); console.log('tiny-robot.bbmodel', fs.statSync(path.join(here, 'tiny-robot.bbmodel')).size, 'bytes; picture', png.length, 'bytes');
