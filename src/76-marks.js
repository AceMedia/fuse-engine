// ---- what is laid over the picture: lines, handles, rings, faces and outlines for editors. Labels and pictures (78) go on the same layer, beneath these.
// A list of things kept under names. It only keeps them; the engine draws them.
class Shelf {
  constructor(changed = () => { }) { this.items = new Map; this.changed = changed; this.version = 0; this.old = []; }
  get ids() { return [...this.items.keys()]; }
  has(id) { return this.items.has(id); }
  // change some settings of one that is there, and leave the rest
  update(id, d) { const was = this.items.get(id); if (!was) throw unsure(`There is nothing called ${id} to change: set() it first.`); if (!d || typeof d !== 'object') throw unsure('Say what to change.'); this.items.set(id, this.read(d, was)); this.touch(); return this; }
  remove(id) { if (!this.items.has(id)) return false; this.shelve(id); this.items.delete(id); this.touch(); return true; }
  clear() { if (!this.items.size) return; for (const id of this.ids) this.shelve(id); this.items.clear(); this.touch(); }
  shelve(id) { const it = this.items.get(id); if (it && it.card) this.old.push(it.card); }
  touch() { this.version++; this.changed(); }
}
const DEPTHS = ['test', 'always', 'dim'];
const inkOf = (c, what = 'colour') => { numbers(c, what, c && c.length === 3 ? 3 : 4); if (c.length < 3 || c.length > 4) throw unsure(`${what} is [r, g, b, a].`); return [c[0], c[1], c[2], c[3] ?? 1]; };
const pixels = (v, or, what) => { if (v == null) return or; if (!(v > 0 && v < 1e4)) throw unsure(`${what} must be above 0.`); return v; };
const oneOf = (v, all, what) => { if (!all.includes(v)) throw unsure(`${what} is ${all.map(x => `'${x}'`).join(', ').replace(/, ([^,]*)$/, ' or $1')}.`); return v; };
const share01 = (v, what) => { if (!(v >= 0 && v <= 1)) throw unsure(`${what} is a number from 0 to 1.`); return v; };
const DRAWN = { triangles: 3, lines: 2, points: 1 }; // corners in one of each

class Overlay extends Shelf {
  set(id, d) { if (!d || typeof d !== 'object') throw unsure('Say what to draw: lines, points, triangles, paths, rings, discs or an outline.'); const was = this.items.get(id), it = this.read(d, null); if (was) { it.card = was.card; it.fresh = null; } this.items.set(id, it); this.touch(); return this; }
  // was: the settings to start from, or null. fresh: which lists the card has yet to be given; null for all of them
  read(d, was) {
    const it = { triangles: null, lines: null, points: null, paths: null, rings: null, discs: null, outline: null, colours: null, sizes: null, closed: false, round: false, colour: [1, 1, 1, 1], width: 1, size: 6, units: 'pixels', shape: 'round', edge: null, edgeWidth: 1, depth: 'test', dim: .25, matrix: null, keepSize: false, faceCamera: false, visible: true, card: null, fresh: null, ...was }, given = k => d[k] !== undefined, list = (v, k, each) => v && v.length ? new Float32Array(numbers(v, k, each)) : null;
    for (const k in DRAWN) if (given(k)) it[k] = list(d[k], k, DRAWN[k] * 3);
    if (given('paths')) { if (d.paths && !(Array.isArray(d.paths) && d.paths.every(p => p && typeof p === 'object'))) throw unsure('paths is a list of lists, each with three numbers for each place.'); it.paths = d.paths && d.paths.length ? d.paths.map(p => new Float32Array(numbers(p, 'a path', 3))) : null; }
    for (const k of ['rings', 'discs']) if (given(k)) it[k] = d[k] && d[k].length ? Array.from(d[k], r => { if (!r || !(r.radius > 0 && r.radius < 1e30)) throw unsure(`Each of ${k} needs a centre and a radius above 0.`); const n = r.normal ? V.norm([...numbers(r.normal, 'normal', 3, 1)]) : null; if (n && !V.len(n)) throw unsure('normal must point somewhere.'); return { centre: [...numbers(r.centre || [0, 0, 0], 'centre', 3, 1)], normal: n, radius: r.radius }; }) : null;
    if (given('outline')) { const t = d.outline == null ? [] : Array.isArray(d.outline) ? d.outline : [d.outline]; if (!t.every(v => typeof v === 'string' || Number.isInteger(v))) throw unsure('outline is a node, or a list of them, by number or name.'); it.outline = t.length ? [...t] : null; }
    if (given('colours')) it.colours = list(d.colours, 'colours', 4); if (given('sizes')) { it.sizes = list(d.sizes, 'sizes', 1); if (it.sizes && !it.sizes.every(v => v >= 0 && v < 1e6)) throw unsure('sizes must be 0 or more.'); }
    if (given('colour')) it.colour = inkOf(d.colour || [1, 1, 1, 1]); if (given('edge')) it.edge = d.edge ? inkOf(d.edge, 'edge') : null; for (const [k, or] of [['width', 1], ['edgeWidth', 1], ['size', 6]]) if (given(k)) it[k] = pixels(d[k], or, k);
    if (given('units')) it.units = oneOf(d.units, ['pixels', 'world'], 'units'); if (given('shape')) it.shape = oneOf(d.shape, ['round', 'ring', 'square'], 'shape'); if (given('depth')) it.depth = oneOf(d.depth || 'test', DEPTHS, 'depth'); if (given('dim')) it.dim = share01(d.dim, 'dim'); if (given('matrix')) it.matrix = d.matrix ? matrixOf(d.matrix) : null; for (const k of ['closed', 'round', 'keepSize', 'faceCamera', 'visible']) if (given(k)) it[k] = !!d[k];
    if (it.units === 'world' && it.points && !it.sizes && (was ? was.size : d.size) == null) throw unsure('Give the size in metres when units is world.');
    if (it.sizes && it.points && it.sizes.length !== it.points.length / 3) throw unsure(`sizes must hold one number for each point, ${it.points.length / 3} in all, not ${it.sizes.length}.`);
    if (it.colours) { const has = [...Object.keys(DRAWN), 'paths'].filter(k => it[k]); if (has.length !== 1 || it.rings || it.discs) throw unsure('colours go with one list only: put other things under another name.'); const n = has[0] === 'paths' ? it.paths.reduce((s, p) => s + p.length / 3, 0) : it[has[0]].length / 3; if (it.colours.length !== n * 4) throw unsure(`colours must hold four numbers for each place, ${n * 4} in all, not ${it.colours.length}.`); }
    if (was) { it.fresh = was.fresh && new Set(was.fresh); if (it.fresh) { for (const k of ['triangles', 'lines', 'points', 'paths', 'rings', 'discs']) if (given(k) || (given('colours') || given('sizes') && k === 'points') && it[k]) it.fresh.add(k); if (given('closed')) it.fresh.add('paths'); } }
    return it;
  }
  // some nodes have gone, and their numbers may be used again
  forget(gone) { for (const [id, it] of this.items) if (it.outline && it.outline.some(t => gone.has(t))) { it.outline = it.outline.filter(t => !gone.has(t)); this.touch(); } }
}

// two directions across a normal, for a ring that lies flat
const across = n => { const a = V.norm(V.cross(Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0], n)); return [a, V.cross(n, a)]; };
const ROUND = 64;
// What one list of a mark becomes on the card. Each: { key, kind, data, n, colour, size }, where data has everything about one corner or one line together.
function setsOf(it, key) {
  const c = it.colours, weave = (n, ...from) => { let w = 0; for (const [, k] of from) w += k; const o = new Float32Array(n * w); let at = 0; for (const [a, k, step = k, off = 0] of from) { for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) o[i * w + at + j] = a[i * step + off + j]; at += k; } return o; };
  if (key === 'triangles') { const n = it.triangles.length / 3; return [{ key, kind: 0, n, colour: !!c, data: c ? weave(n, [it.triangles, 3], [c, 4]) : it.triangles }]; }
  if (key === 'lines') { const n = it.lines.length / 6; return [{ key, kind: 1, n, colour: !!c, data: c ? weave(n, [it.lines, 6], [c, 8]) : it.lines }]; }
  if (key === 'points') { const n = it.points.length / 3, s = it.sizes, from = [[it.points, 3]]; if (s) from.push([s, 1]); if (c) from.push([c, 4]); return [{ key, kind: 2, n, colour: !!c, size: !!s, data: from.length > 1 ? weave(n, ...from) : it.points }]; }
  if (key === 'paths') { // every place to the next one
    const shut = it.closed, w = c ? 14 : 6; let n = 0; for (const p of it.paths) { const k = p.length / 3; n += k < 2 ? k : shut && k > 2 ? k : k - 1; } const o = new Float32Array(n * w); let at = 0, base = 0;
    for (const p of it.paths) { const k = p.length / 3, m = k < 2 ? k : shut && k > 2 ? k : k - 1; for (let i = 0; i < m; i++, at += w) { const j = k < 2 ? 0 : (i + 1) % k; for (let q = 0; q < 3; q++) { o[at + q] = p[i * 3 + q]; o[at + 3 + q] = p[j * 3 + q]; } if (c) for (let q = 0; q < 4; q++) { o[at + 6 + q] = c[(base + i) * 4 + q]; o[at + 10 + q] = c[(base + j) * 4 + q]; } } base += k; }
    return n ? [{ key, kind: 3, n, colour: !!c, data: o }] : [];
  }
  const out = [], lying = it[key].filter(r => r.normal), facing = it[key].filter(r => !r.normal), ring = key === 'rings'; // rings and discs
  if (facing.length) out.push({ key: key + ' facing', kind: 2, n: facing.length, size: true, metres: true, shape: ring ? 1 : 0, middle: ring, data: Float32Array.from(facing.flatMap(r => [...r.centre, r.radius * 2])) });
  if (lying.length) { const each = ring ? 6 : 9, o = new Float32Array(lying.length * ROUND * each); lying.forEach((r, i) => { const [X, Y] = across(r.normal), at = k => { const t = (k % ROUND) / ROUND * 2 * Math.PI, a = Math.cos(t) * r.radius, b = Math.sin(t) * r.radius; return [0, 1, 2].map(j => r.centre[j] + X[j] * a + Y[j] * b); }; for (let k = 0, a = at(0); k < ROUND; k++) { const b = at(k + 1); o.set(ring ? [...a, ...b] : [...r.centre, ...a, ...b], (i * ROUND + k) * each); a = b; } }); out.push({ key: key + ' flat', kind: ring ? 3 : 0, n: lying.length * ROUND * (ring ? 1 : 3), data: o }); }
  return out;
}

const onlyOutlines = marks => marks.every(it => it.outline && !it.lines && !it.triangles && !it.points && !it.paths && !it.rings && !it.discs);
Object.assign(Engine.prototype, {
  // a camera and a picture's size, as the layer needs them. dot: dots in one CSS pixel, kx and ky: how much of the camera's picture shows
  eyeFor(cam, w, h, dot, kx = 1, ky = 1, own = this.camera) {
    const span = cam.far - cam.near, [n, f] = cam.flat ? [cam.near - span * 4, cam.far + span * 4] : [own.near ? cam.near : Math.min(cam.near, cam.far * 2e-4), own.far ? cam.far : cam.far * 20], P = M.proj(cam.hw, cam.hh, cam.ox, cam.oy, n, f, cam.flat);
    for (let i = 0; i < 4; i++) { const v = i * 4; P[v] = P[v] / kx + P[v + 3] * (1 / kx - 1); P[v + 1] = P[v + 1] / ky + P[v + 3] * (1 / ky - 1); } return { cam, w, h, dot, VP: M.mul(P, cam.V), px: h / 2 * P[5] };
  },
  // metres in one CSS pixel at a place, and how far in front of the camera that is
  metresAt(E, p) { const z = -M.point(E.cam.V, p)[2]; return { z, size: (E.cam.flat ? 1 : Math.max(z, 1e-9)) * E.dot / E.px }; },
  // One layer: colour and depth at one size. The layer is laid over the picture whole, so nothing in it touches the picture beneath.
  layerFor(w, h, L, hard = false) {
    const { g, gl } = this; if (L && L.g === g && L.w === w && L.h === h) return L; this.dropLayer(L); const ms = hard ? 0 : g.ms8, t = g.tex2(w, h, gl.RGBA8, 0, 0, null, hard ? gl.NEAREST : gl.LINEAR), d = g.rb(w, h, gl.DEPTH_COMPONENT24, ms, 4), r = g.rb(w, h, gl.RGBA8, ms, 4), draw = g.fbo([r], d), out = g.fbo([t]); return { g, w, h, t, draw, out, held: [t, d, r, draw, out], key: '', shape: '' };
  },
  dropLayer(L) { if (L && L.g === this.g) this.g.free(...L.held); },
  // the programs for all that is laid over the picture now
  inkFor() {
    const marks = [...this.overlay.items.values()].filter(i => i.visible), tags = [...this.sprites.items.values()].filter(i => i.visible), motes = this.traced && this.particles.items.size ? this.particles.shown().length : 0, laid = this.particles.shown(true).length, two = this.scene2d.any || laid > 0;
    const many = !!this.flat && this.flat.batches.length > 0, more = k => many ? [k, k + 'I'] : [k];
    return [two && 'flat2', ...(two ? this.scene2d.more : []), marks.length && 'over', tags.length && 'sprite', (motes || laid) && 'mote', (motes || laid || two && this.scene2d.tests || [...marks, ...tags].some(i => i.depth !== 'always')) && more('shadow'), marks.some(i => i.outline) && more('mask'), marks.some(i => i.outline) && 'around'].flat().filter(Boolean);
  },
  drawOverlay() {
    const { g, gl, m, canvas: c, overlay, sprites } = this, W = c.width, H = c.height; for (const s of [overlay, sprites, this.particles, this.scene2d]) for (const k of s.old.splice(0)) if (k.g === g) g.free(...k.held);
    const marks = [...overlay.items.values()].filter(i => i.visible), tags = this.sprites.items.size ? [...sprites.items.values()].filter(i => i.visible) : [], motes = this.traced && this.particles.items.size ? this.particles.shown() : [], laid = this.particles.shown(true), two = this.scene2d.any || laid.length > 0; if (!marks.length && !tags.length && !motes.length && !two || !m) { this.overDirty = false; return; }
    if (!g.all(this.inkFor())) { this.overDirty = true; return; }
    const { cam, kx, ky, w } = this.sight(), cell = this.scene2d.cell, small = cell > 1 && (two || motes.length > 0), all = !small || marks.length || tags.length, lay = (L, E, shape, tags, marks, motes, two) => { const key = shape + ' ' + (this.stirred || 0) + ' ' + overlay.version + ' ' + sprites.version + ' ' + this.scene2d.version + ' ' + (motes.length || laid.length ? this.particles.version : '') + (this.scene2d.wantsLight && this.scene2d.lighting.scene ? [this.lightKey, this.world.rotation, this.options.exposure].join() : ''); if (key !== L.key) { this.fillLayer(L, E, tags, marks, shape, motes, this, two); L.key = key; } }, put = (L, box, crop) => { g.flat(null, W, H); if (crop) gl.viewport(...crop); this.over(); g.set(g.use('copy'), { uC: L.direct || L.t, uBox: [0, 0, ...box] }); g.tri(); if (crop) gl.viewport(0,0,W,H); gl.disable(gl.BLEND); };
    if (small) { const sw = Math.ceil(W / cell), sh = Math.ceil(H / cell), L = this.small = this.layerFor(sw, sh, this.small, true), E = this.eyeFor(cam, sw, sh, sw / w); lay(L, E, this.geometry + ' ' + E.VP.join(), [], [], motes, two); put(L, [kx, ky]); } else if (this.small) { this.dropLayer(this.small); this.small = null; } // the art's own size, and then each dot of it is a square
    if (all) { const E = this.eyeFor(cam, W, H, W / w, kx, ky), crop = !tags.length && !two && !motes.length && marks.length && onlyOutlines(marks) && this.cropOutlines(E, marks), L = this.layer = this.layerFor(E.w, E.h, this.layer); lay(L, E, this.geometry + ' ' + E.VP.join(), tags, marks, small ? [] : motes, two && !small); put(L, [1, 1], crop); }
    this.overDirty = false;
  },
  over() { const { gl } = this; gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); },
  // Everything on the layer: the depth of the model first where it is wanted, then outlines, flat things (82), labels from the back, and marks in their own order.
  fillLayer(L, E, tags, marks, shape, motes = [], from = this, two = false) {
    this.bend(); const { g, gl, m, flat } = this, { w, h, VP } = E; gl.bindFramebuffer(gl.FRAMEBUFFER, L.draw); gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0);
    if (L.shape !== shape && (motes.length || two && (this.scene2d.tests || this.particles.shown(true).length) || [...tags, ...marks].some(i => i.depth !== 'always'))) { L.shape = shape; gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); const seen = { uVP: VP, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes, uSeed: 0 }; g.set(g.use('shadow'), seen); gl.bindVertexArray(m.vao); if (flat.solidCount) gl.drawElements(gl.TRIANGLES, flat.solidCount, gl.UNSIGNED_INT, 0); const many = this.readyCopies(); if (many.length) { g.set(g.use('shadowI'), seen); this.drawCopies(many, edgesOf(VP), null, b => !b.clear); } gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); } // glass hides nothing
    gl.depthMask(false); const round = marks.filter(i => i.outline), lined = round.length && this.outlines(L, E, round);
    L.direct = null;
    if (lined && !tags.length && !two && !motes.length && onlyOutlines(marks)) {
      L.direct = L.edges.t[2]; gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); return;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, L.draw); gl.clear(gl.COLOR_BUFFER_BIT); this.over(); if (lined) { gl.disable(gl.DEPTH_TEST); g.set(g.use('copy'), { uC: L.edges.t[2], uBox: [0, 0, 1, 1] }); g.tri(); }
    if (two) this.draw2d(E, from); if (motes.length) this.layMotes(E, motes, from); if (tags.length) this.drawSprites(E, tags); for (const it of marks) this.drawMark(E, it); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); this.settleLayer(L, L.out);
  },
  settleLayer(L, to) { const { gl } = this; gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, L.draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(0, 0, L.w, L.h, 0, 0, L.w, L.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); },
  // how a thing is drawn against the model: [compare, strength] for each go
  goes(it) { const { gl } = this; return it.depth === 'always' ? [[0, 1]] : it.depth === 'dim' ? [[gl.GREATER, it.dim], [gl.LEQUAL, 1]] : [[gl.LEQUAL, 1]]; },
  compare(f) { const { gl } = this; if (f) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(f); } else gl.disable(gl.DEPTH_TEST); },
  drawMark(E, it) {
    const { g, gl } = this, card = this.markOnCard(it); if (!card.sets.size) return; const { cam, dot } = E; let W = it.matrix, grow = 1; if (it.keepSize || it.faceCamera) { const B = W || M.id(), at = [B[12], B[13], B[14]], k = it.keepSize ? this.metresAt(E, at) : { z: 1, size: 1 }; if (it.keepSize && !cam.flat && k.z <= 0) return; W = [...B]; for (let i = 0; i < 3; i++) { const l = Math.hypot(B[i * 4], B[i * 4 + 1], B[i * 4 + 2]); for (let j = 0; j < 3; j++) W[i * 4 + j] = (it.faceCamera ? cam.m[i * 4 + j] * l : B[i * 4 + j]) * k.size; } }
    if (W) grow = Math.max(...[0, 4, 8].map(i => Math.hypot(W[i], W[i + 1], W[i + 2]))); const q = g.use('over'), SHAPES = ['round', 'ring', 'square'], near = it.depth === 'always' ? 0 : cam.flat ? 2e-4 : 2e-3; g.set(q, { uVP: W ? M.mul(E.VP, W) : E.VP, uHalf: [E.w / 2, E.h / 2], uNear: near, uDot: dot });
    for (const [f, k] of this.goes(it)) { this.compare(f); for (const edge of it.edge ? [it.edgeWidth * dot, 0] : [0]) { const c = edge ? it.edge : it.colour; for (const s of card.sets.values()) {
      if (edge && !s.kind) continue; const half = it.width * dot / 2 + edge, metres = s.metres || it.units === 'world'; g.set(q, { uCol: [c[0], c[1], c[2], c[3] * k * (edge ? it.colour[3] : 1)], uPlain: !!edge, uKind: s.kind === 1 && it.round ? 3 : s.kind, uShape: s.shape ?? SHAPES.indexOf(it.shape), uWide: half, uMore: s.middle ? half : edge, uPx: s.kind === 2 && metres ? E.px * grow : 0 });
      gl.bindVertexArray(s.vao); gl.vertexAttrib1f(4, it.size); gl.vertexAttrib4f(2, 1, 1, 1, 1); gl.vertexAttrib4f(3, 1, 1, 1, 1); if (s.kind) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.n); else gl.drawArrays(gl.TRIANGLES, 0, s.n);
    } } } gl.bindVertexArray(null);
  },
  // Give the card what has changed. Lists that keep their kind keep their buffer, so a mark can be sent again every frame.
  markOnCard(it) {
    const { g, gl } = this, KEYS = ['triangles', 'discs', 'lines', 'paths', 'rings', 'points']; let card = it.card; if (!card || card.g !== g) { card = it.card = { g, held: [], sets: new Map }; it.fresh = null; } if (it.fresh && !it.fresh.size) return card;
    const next = new Map; for (const key of KEYS) { if (it.fresh && !it.fresh.has(key)) { for (const [k, s] of card.sets) if (s.key.split(' ')[0] === key) next.set(k, s); continue; } if (!it[key]) continue; for (const s of setsOf(it, key)) { const was = card.sets.get(s.key), same = was && was.kind === s.kind && !!was.colour === !!s.colour && !!was.size === !!s.size; if (same) { s.vao = was.vao; s.buffer = was.buffer; } else { s.vao = g.hold('VertexArray', gl.createVertexArray(), 0); s.buffer = g.hold('Buffer', gl.createBuffer(), 0); }
      gl.bindVertexArray(same ? null : s.vao); gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer); gl.bufferData(gl.ARRAY_BUFFER, s.data, gl.DYNAMIC_DRAW); const h = g.held.get(s.buffer); if (h) { g.bytes += s.data.byteLength - h.bytes; h.bytes = s.data.byteLength; }
      if (!same) { const size = s.kind === 0 || s.kind === 2 ? 3 : 6, all = (size + (s.size ? 1 : 0) + (s.colour ? size === 6 ? 8 : 4 : 0)) * 4, put = (i, n, at) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, all, at * 4); gl.vertexAttribDivisor(i, s.kind ? 1 : 0); }; put(0, 3, 0); if (size === 6) put(1, 3, 3); if (s.size) put(4, 1, 3); const at = size + (s.size ? 1 : 0); if (s.colour) { put(2, 4, at); if (size === 6) put(3, 4, at + 4); } gl.bindVertexArray(null); }
      s.data = null; next.set(s.key, s); } }
    for (const [k, s] of card.sets) if (!next.has(k) || next.get(k).vao !== s.vao) g.free(s.vao, s.buffer); card.sets = next; card.held = [...next.values()].flatMap(s => [s.vao, s.buffer]); it.fresh = new Set; return card;
  },
  // Outlines round nodes. Each asks for the shape of its nodes, then how far every dot near it is from that shape.
  outlineArea(E, list) {
    const { flat } = this, { w, h, dot } = E, N = flat.model.nodes, result = [];
    for (const it of list) {
      const under = new Set; for (const t of it.outline) { const i = typeof t === 'number' ? t : N.findIndex(n => n.name === t); if (N[i] && !N[i].gone) for (const k of flat.under(i)) under.add(k); } const mine = flat.items.filter(o => !o.hidden && under.has(o.node)); if (!mine.length) continue;
      const wide = Math.min(it.width * dot, 24), pad = Math.ceil(wide) + 2, box = [w, h, 0, 0]; let whole = false; for (const o of mine) for (let i = 0; i < 8; i++) { const [x, y, z] = [i & 1 ? o.hi[0] : o.lo[0], i & 2 ? o.hi[1] : o.lo[1], i & 4 ? o.hi[2] : o.lo[2]], P = E.VP, W = P[3] * x + P[7] * y + P[11] * z + P[15]; if (W <= 1e-6) { whole = true; break; } const X = ((P[0] * x + P[4] * y + P[8] * z + P[12]) / W + 1) / 2 * w, Y = ((P[1] * x + P[5] * y + P[9] * z + P[13]) / W + 1) / 2 * h; box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y); }
      const x0 = whole ? 0 : clamp(Math.floor(box[0]) - pad, 0, w), y0 = whole ? 0 : clamp(Math.floor(box[1]) - pad, 0, h), x1 = whole ? w : clamp(Math.ceil(box[2]) + pad, 0, w), y1 = whole ? h : clamp(Math.ceil(box[3]) + pad, 0, h); if (x1 <= x0 || y1 <= y0) continue; result.push({ it, mine, wide, pad, x0, y0, x1, y1 });
    } return result;
  },
  // A small selection needs only a small layer. Keep one texel per screen pixel and room for both passes at the edges.
  // The fixed size lets the layer follow a turning view without reallocating it at every frame.
  cropOutlines(E, marks) {
    const boxes = this.outlineArea(E, marks); if (!boxes.length) return;
    const W = E.w, H = E.h, w = Math.ceil(W / 3), h = Math.ceil(H / 2);
    let l = W, b = H, r = 0, t = 0;
    for (const a of boxes) { l = Math.min(l, a.x0 - a.pad); b = Math.min(b, a.y0 - a.pad); r = Math.max(r, a.x1 + a.pad); t = Math.max(t, a.y1 + a.pad); }
    if (r - l > w || t - b > h) return;
    const x = clamp(Math.floor((l + r - w) / 2), 0, W - w), y = clamp(Math.floor((b + t - h) / 2), 0, H - h), P = E.VP.slice();
    for (let i = 0; i < 16; i += 4) { P[i] = (P[i] * W + (W - 2 * x - w) * P[i + 3]) / w; P[i + 1] = (P[i + 1] * H + (H - 2 * y - h) * P[i + 3]) / h; }
    E.VP = P; E.w = w; E.h = h; return [x, y, w, h];
  },
  outlines(L, E, list) {
    const { g, gl, m } = this, { w, h } = E; let any = false; if (!L.edges) { const t = [0, 1, 2].map(() => g.tex2(w, h, gl.RGBA8, 0, 0, null, gl.LINEAR)), fb = t.map(x => g.fbo([x])); L.edges = { t, fb }; L.held.push(...t, ...fb); }
    const [shapeT, rowT] = L.edges.t, [shapeF, rowF, outF] = L.edges.fb; gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, outF); gl.clear(gl.COLOR_BUFFER_BIT);
    for (const { it, mine, wide, pad, x0, y0, x1, y1 } of this.outlineArea(E, list)) {
      any = true;
      gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, L.draw); gl.clear(gl.COLOR_BUFFER_BIT); const wear = { uVP: E.VP, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes }, plain = mine.filter(o => !o.batch), cards = mine.length > plain.length ? this.readyCopies() : [], shapes = () => { if (plain.length) { g.set(g.use('mask'), wear); gl.bindVertexArray(m.vao); for (const o of plain) gl.drawElements(gl.TRIANGLES, o.count, gl.UNSIGNED_INT, o.i * 4); } if (cards.length) { g.set(g.use('maskI'), wear); for (const o of mine) if (o.batch) this.drawOwn(cards.find(x => x.b === o.batch), o); } };
      gl.colorMask(true, false, false, false); this.compare(0); shapes(); if (it.depth !== 'always') { gl.colorMask(false, true, false, false); this.compare(gl.LEQUAL); shapes(); } gl.colorMask(true, true, true, true); gl.disable(gl.DEPTH_TEST); this.settleLayer(L, shapeF);
      const q = g.use('around'); g.set(q, { uWide: wide, uDim: it.depth === 'always' ? 1 : it.depth === 'dim' ? it.dim : 0, uCol: it.colour }); gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, rowF); g.set(q, { uC: shapeT, uDown: false }); gl.scissor(x0, Math.max(0, y0 - pad), x1 - x0, Math.min(h, y1 + pad) - Math.max(0, y0 - pad)); g.tri(); gl.bindFramebuffer(gl.FRAMEBUFFER, outF); gl.scissor(x0, y0, x1 - x0, y1 - y0); this.over(); g.set(q, { uC: rowT, uDown: true }); g.tri(); gl.disable(gl.SCISSOR_TEST);
    } gl.disable(gl.BLEND); return any;
  }
});
