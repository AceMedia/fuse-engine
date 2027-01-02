// ---- from a model to flat lists the graphics card can use. One corner is 48 bytes: the same bytes are a vertex buffer and a texture.
// words: 0-2 place, 3 normal, 4-5 uv, 6 tangent, 7 colour, 8-9 second uv, 10 material, 11 object
const STRIDE = 12;
function dressCorners(it, p, f, u, start, end, list) {
  for (let q = start; q < end; q++) {
    const k = list ? list[q] : q, o = (it.v + k) * STRIDE;
    if (p.uv) { f[o + 4] = p.uv[k * 2]; f[o + 5] = p.uv[k * 2 + 1]; }
    if (p.uv1) { f[o + 8] = p.uv1[k * 2]; f[o + 9] = p.uv1[k * 2 + 1]; }
    let c = 0xffffffff; if (p.col) { c = 0; for (let j = 0; j < 4; j++) c |= Math.round(clamp(p.col[k * 4 + j], 0, 1) * 255) << j * 8; }
    u[o + 7] = c; u[o + 10] = it.material; u[o + 11] = it.object;
  }
}
// Keep the common rigid transform hot across full poses and contiguous edits.
function placeRigid(p, it, f, u, start, end, m, c, lo, hi) {
  const { pos, nrm } = p;
  const xx = m[0], xy = m[4], xz = m[8], xw = m[12];
  const yx = m[1], yy = m[5], yz = m[9], yw = m[13];
  const zx = m[2], zy = m[6], zz = m[10], zw = m[14];
  const ax = c[0], ay = c[3], az = c[6], bx = c[1], by = c[4], bz = c[7], dx = c[2], dy = c[5], dz = c[8];
  let x0 = lo[0], y0 = lo[1], z0 = lo[2], x1 = hi[0], y1 = hi[1], z1 = hi[2];
  for (let i = start * 3, o = (it.v + start) * STRIDE; i < end * 3; i += 3, o += STRIDE) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2], a = nrm[i], b = nrm[i + 1], d = nrm[i + 2];
    const X = xx * x + xy * y + xz * z + xw, Y = yx * x + yy * y + yz * z + yw, Z = zx * x + zy * y + zz * z + zw;
    f[o] = X; f[o + 1] = Y; f[o + 2] = Z;
    if (X < x0) x0 = X; if (X > x1) x1 = X;
    if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    if (Z < z0) z0 = Z; if (Z > z1) z1 = Z;
    if (X !== X || Y !== Y || Z !== Z) x0 = NaN;
    u[o + 3] = pack(ax * a + ay * b + az * d, bx * a + by * b + bz * d, dx * a + dy * b + dz * d);
  }
  lo[0] = x0; lo[1] = y0; lo[2] = z0; hi[0] = x1; hi[1] = y1; hi[2] = z1;
}
// Keep the scan separate from posing, so the first local edit need not compile the whole pose loop again.
function measureBlock(f, it, n, blocks, i) {
  const start = (it.v + i * 1024) * STRIDE, end = (it.v + Math.min(n, (i + 1) * 1024)) * STRIDE;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let j = start; j < end; j += STRIDE) {
    const x = f[j], y = f[j+1], z = f[j+2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const base = i * 6;
  blocks[base] = x0; blocks[base+1] = y0; blocks[base+2] = z0;
  blocks[base+3] = x1; blocks[base+4] = y1; blocks[base+5] = z1;
}
function normalsFor(pos, idx) { // smooth, weighted by area, joined where corners share a place
  const w = weld(pos, null).idx, acc = new Float32Array(pos.length); for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const k of [a, b, c]) { const j = w[k / 3] * 3; acc[j] += nx; acc[j + 1] += ny; acc[j + 2] += nz; } }
  const out = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) { const j = w[i / 3] * 3, l = Math.hypot(acc[j], acc[j + 1], acc[j + 2]) || 1; out[i] = acc[j] / l; out[i + 1] = acc[j + 1] / l; out[i + 2] = acc[j + 2] / l; } return out;
}
// sharp edges stay sharp: where a file has no normals, corners are split if their faces turn by more than 35 degrees
function facet(p) {
  const { pos, idx } = p, w = weld(pos, null).idx, nf = idx.length / 3, fn = new Float32Array(idx.length), head = new Int32Array(pos.length / 3).fill(-1), next = new Int32Array(idx.length);
  for (let f = 0; f < nf; f++) { const a = idx[f * 3] * 3, b = idx[f * 3 + 1] * 3, c = idx[f * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; fn[f * 3] = uy * vz - uz * vy; fn[f * 3 + 1] = uz * vx - ux * vz; fn[f * 3 + 2] = ux * vy - uy * vx; for (let k = 0; k < 3; k++) { const j = w[idx[f * 3 + k]]; next[f * 3 + k] = head[j]; head[j] = f * 3 + k; } }
  const N = idx.length, o = { ...p, pos: new Float32Array(N * 3), nrm: new Float32Array(N * 3), uv: p.uv && new Float32Array(N * 2), uv1: p.uv1 && new Float32Array(N * 2), col: p.col && new Float32Array(N * 4), idx: new Uint32Array(N), tan: null }, COS = Math.cos(35 * Math.PI / 180);
  for (let i = 0; i < N; i++) { const v = idx[i], f = (i / 3 | 0) * 3, ax = fn[f], ay = fn[f + 1], az = fn[f + 2], al = Math.hypot(ax, ay, az) || 1; let x = 0, y = 0, z = 0, guard = 0; for (let c = head[w[v]]; c >= 0 && guard++ < 64; c = next[c]) { const g = (c / 3 | 0) * 3, bx = fn[g], by = fn[g + 1], bz = fn[g + 2], bl = Math.hypot(bx, by, bz) || 1; if ((ax * bx + ay * by + az * bz) / (al * bl) > COS) { x += bx; y += by; z += bz; } } const l = Math.hypot(x, y, z) || 1; o.idx[i] = i; for (let k = 0; k < 3; k++) o.pos[i * 3 + k] = pos[v * 3 + k]; o.nrm[i * 3] = x / l; o.nrm[i * 3 + 1] = y / l; o.nrm[i * 3 + 2] = z / l; if (o.uv) { o.uv[i * 2] = p.uv[v * 2]; o.uv[i * 2 + 1] = p.uv[v * 2 + 1]; } if (o.uv1) { o.uv1[i * 2] = p.uv1[v * 2]; o.uv1[i * 2 + 1] = p.uv1[v * 2 + 1]; } if (o.col) for (let k = 0; k < 4; k++) o.col[i * 4 + k] = p.col[v * 4 + k]; }
  return o;
}
function tangentsFor(p) {
  const { pos, uv, idx, nrm } = p, n = pos.length / 3, T = new Float32Array(n * 3), B = new Float32Array(n * 3), out = new Float32Array(n * 4);
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]], u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1], d = u1 * v2 - u2 * v1; if (!d) continue; const s = 1 / d; for (let k = 0; k < 3; k++) { const e1 = pos[b * 3 + k] - pos[a * 3 + k], e2 = pos[c * 3 + k] - pos[a * 3 + k], t = (e1 * v2 - e2 * v1) * s, q = (e2 * u1 - e1 * u2) * s; for (const j of [a, b, c]) { T[j * 3 + k] += t; B[j * 3 + k] += q; } } }
  for (let i = 0; i < n; i++) { const N = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], t = [T[i * 3], T[i * 3 + 1], T[i * 3 + 2]], q = V.norm(V.sub(t, V.mul(N, V.dot(N, t)))), b = V.cross(N, q), s = V.dot(b, [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]]) > 0 ? -1 : 1; out.set([...q, s], i * 4); } return out; // glTF: v runs down the picture
}

const clearOf = q => q.alphaMode === 'BLEND' || q.transmission > 0;
class Flat {
  constructor(model, together = false, rigidWorld = null) {
    this.rigidWorld = Array.isArray(rigidWorld) ? new Set(rigidWorld) : null;
    this.model = model; this.together = together; this.materials = model.materials.slice(); this.plain = -1; this.items = this.gather(); this.number(); if (!this.triangles && !this.batches.length && !model.empty) throw bad('There are no surfaces in this file to show.'); this.room();
    for (const it of this.items) { this.join(it); this.dress(it); }
    this.know(); this.pose(null); this.pictures = model.pictures; model.materials = this.materials.slice();
  }
  // everything in the tree that has a surface, solid things first
  gather() {
    const { model, materials: mats } = this, items = []; this.bent = new Set; // meshes that have just been given tangents
    const visit = i => { const n = model.nodes[i]; if (!n || n.seen) return; n.seen = true; if (n.mesh >= 0 && model.meshes[n.mesh]) for (let p of model.meshes[n.mesh].prims) {
      if (!p.nrm) { const f = p.joints || p.targets.length ? { ...p, nrm: normalsFor(p.pos, p.idx) } : { ...facet(p), from: p.idx, given: p.pos.length / 3 }; Object.assign(p, f); } if (p.material < 0 || !mats[p.material]) { if (this.plain < 0) { this.plain = mats.length; mats.push({ ...MATERIAL(), name: 'Plain', colour: [.8, .8, .8, 1] }); } p.material = this.plain; }
      const q = mats[p.material]; if (p.uv && !p.tan && q.tex.normal && !q.objectNormals) { p.tan = tangentsFor(p); this.bent.add(p); } items.push({ node: i, prim: p, count: p.idx.length, material: p.material, object: items.length, name: n.name, clear: clearOf(q) }); } n.children.forEach(visit); };
    // each volume used gets a row in the volume table, and so a bit that says a ray is inside it
    model.nodes.forEach(n => n.seen = false); model.roots.forEach(visit); this.volumes = []; for (const q of mats) if (q.slot) q.slot = 0; for (const it of items) { const q = mats[it.material]; if (!q.volume) continue; if (!it.prim.faced) { it.prim.faced = true; outward(it.prim); } let k = this.volumes.findIndex(v => v.of === q); if (k < 0 && this.volumes.length < 31) k = this.volumes.push({ of: q, volume: q.volume, grid: q.grid, node: it.node }) - 1; q.slot = k + 1; } if (items.some(it => mats[it.material].volume && !mats[it.material].slot)) model.warnings.push('Only the first 31 volumes are drawn'); return items.sort((a, b) => a.clear - b.clear);
  }
  // where each object's corners and triangles go in the lists
  number() { this.group(); let nv = 0, ni = 0; for (const it of this.items) { it.v = nv; it.i = ni; nv += it.n = it.batch ? 0 : it.prim.pos.length / 3; ni += it.count = it.batch ? 0 : it.prim.idx.length; } if (nv > 2e7 || ni > 3e7) throw new FuseError('too-big', 'This model is too big to open here: the limit is ten million triangles.'); this.solidCount = this.items.filter(i => !i.clear).reduce((s, i) => s + i.count, 0); this.vertices = nv; this.triangles = ni / 3; }
  room() { this.buf = new ArrayBuffer(this.vertices * STRIDE * 4); this.f = new Float32Array(this.buf); this.u = new Uint32Array(this.buf); this.idx = new Uint32Array(this.triangles * 3); }
  // which objects are cut-outs or shadow catchers, and which ones the animations can move
  know() {
    const { model, items } = this; this.parts = []; for (const it of items) this.parts[it.object] = model.nodes[it.node].part || 0; for (let i = 0; i < this.parts.length; i++) this.parts[i] ||= 0;
    const mv = new Set; for (const a of model.animations) for (const t of a.tracks) mv.add(t.node); const moves = i => { for (let k = i; k >= 0; k = model.nodes[k].parent) if (mv.has(k)) return true; return false; };
    for (const it of items) { const s = model.nodes[it.node].skin; it.moves = moves(it.node) || s >= 0 && model.skins[s] && model.skins[s].joints.some(moves); }
  }
  // the corner numbers of one object; a hidden one keeps its room in the list, with every triangle shrunk to nothing, so no mode has to know about it
  join(it) { if (it.batch) { this.layCopies(it); return; } const { idx } = this, { i, v, count } = it, I = it.prim.idx; if (it.hidden) { idx.fill(v, i, i + count); return; } for (let k = 0; k < count; k++) idx[i + k] = I[k] + v; if (it.flipped) for (let k = i; k < i + count; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } }
  // everything about an object's corners that does not move; only: a list, a contiguous {start, length}, or all
  dress(it, only) {
    if (it.batch) return; // its shape and its list of places have all that (75)
    const p = it.prim, { f, u } = this, start = only?.start ?? 0, end = only ? start + only.length : p.pos.length / 3;
    const list = only && only.start === undefined ? only : null;
    dressCorners(it, p, f, u, start, end, list);
  }
  // put every node where it belongs at one moment. Returns each node's own settings.
  stand(anim, time) {
    const N = this.model.nodes, L = N.map(n => ({ t: n.t, r: n.r, s: n.s, m: n.m, w: n.w })); if (anim) for (const tr of anim.tracks) { const l = L[tr.node]; if (!l) continue; const v = sample(tr, time); if (tr.path === 'translation') l.t = v; else if (tr.path === 'rotation') l.r = v; else if (tr.path === 'scale') l.s = v; else l.w = v; if (tr.path !== 'weights') l.m = null; }
    const W = this.world = new Array(N.length), get = i => W[i] || (W[i] = (l => N[i].parent >= 0 ? M.mul(get(N[i].parent), l) : l)(L[i].m || M.trs(L[i].t, L[i].r, L[i].s))); N.forEach((_, i) => get(i)); this.last = [anim, time]; return L;
  }
  // then work out world places. Returns what changed, in corners. only: a set of objects, or whatever the animations can move
  pose(anim, time = 0, only) {
    const L = this.stand(anim, time), W = this.world, all = !this.posed; let from = Infinity, to = 0; for (const it of this.items) if (only ? only.has(it) : all || it.moves) { if (it.batch) { this.layCopies(it); continue; } if (!all && it.byCard && this.canFold(it)) { this.fold(it); continue; } this.place(it, W, L[it.node].w); from = Math.min(from, it.v); to = Math.max(to, it.v + it.prim.pos.length / 3); } this.posed = true; this.measure(); return { from, to };
  }
  measure() {
    if (!this.items.length) { this.bounds = { min: [-1, -1, -1], max: [1, 1, 1], centre: [0, 0, 0], radius: Math.sqrt(3) }; return; } // an empty scene still needs a size, for the lamps and the camera
    const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (const it of this.items) if (!it.batch) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], it.lo[k]); hi[k] = Math.max(hi[k], it.hi[k]); } for (const b of this.batches) b.reach(lo, hi); if (!lo.concat(hi).every(Number.isFinite)) throw bad('This file is damaged: some of its corners are not numbers.'); this.bounds = { min: lo, max: hi, centre: V.mul(V.add(lo, hi), .5), radius: Math.max(1e-6, V.len(V.sub(hi, lo)) / 2) };
  }
  // Prepare bounds for a later edit without delaying the initial pose.
  // An interrupted scan is completed on demand by place().
  prepareBounds(it, limit = 16) {
    if (it.batch || it.late || it.n < 32768 || it.blocks) return true;
    const count = Math.ceil(it.n / 1024);
    const pending = it.pendingBounds ||= { data: new Float32Array(count * 6), next: 0 };
    const end = Math.min(count, pending.next + limit);
    for (; pending.next < end; pending.next++) measureBlock(this.f, it, it.n, pending.data, pending.next);
    if (pending.next < count) return false;
    it.blocks = pending.data;
    it.pendingBounds = null;
    return true;
  }
  place(it, W, weights, only) {
    if (it.batch) return this.layCopies(it);
    const p = it.prim, n = p.pos.length / 3, { f, u } = this, sk = this.model.nodes[it.node].skin >= 0 && p.joints && p.weights ? this.model.skins[this.model.nodes[it.node].skin] : null, mw = p.targets.length ? weights || this.model.meshes[this.model.nodes[it.node].mesh].weights || [] : [], lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; let m = W[it.node], J = null;
    const own = sk && this.byNode(this.model.nodes[it.node]) ? m : null, flip = (!sk || !!own) && M.det3(m) < 0; it.skin = this.model.nodes[it.node].skin; if (!only) it.late = false; if (sk) { J = this.jointsOf(it); m = new Array(16).fill(0); } this.turnOver(it, flip);
    // normals go by the cofactors, so uneven scaling stays right
    let c; const cof = () => { c = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9], m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]]; if (flip) c = c.map(x => -x); }; if (!sk) cof(); it.turn = sk ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : c;
    const start = only?.start ?? 0, end = only ? start + only.length : n;
    const list = only && only.start === undefined ? only : null;
    if (!sk && !mw.length && !list && !p.tan) placeRigid(p, it, f, u, start, end, m, c, lo, hi);
    else for (let q = start; q < end; q++) {
      const k = list ? list[q] : q; let x = p.pos[k * 3], y = p.pos[k * 3 + 1], z = p.pos[k * 3 + 2], a = p.nrm[k * 3], b = p.nrm[k * 3 + 1], d = p.nrm[k * 3 + 2]; const o = (it.v + k) * STRIDE;
      for (let j = 0; j < mw.length; j++) { const w = mw[j], t = p.targets[j]; if (!w || !t) continue; if (t.pos) { x += w * t.pos[k * 3]; y += w * t.pos[k * 3 + 1]; z += w * t.pos[k * 3 + 2]; } if (t.nrm) { a += w * t.nrm[k * 3]; b += w * t.nrm[k * 3 + 1]; d += w * t.nrm[k * 3 + 2]; } }
      if (sk) { m.fill(0); let s = 0; for (let j = 0; j < 4; j++) { const w = p.weights[k * 4 + j], q = J[p.joints[k * 4 + j]]; if (!w || !q) continue; s += w; for (let r = 0; r < 16; r++) m[r] += w * q[r]; } if (!s) for (let r = 0; r < 16; r++) m[r] = own ? own[r] : r % 5 ? 0 : 1; else if (Math.abs(s - 1) > .001) for (let r = 0; r < 16; r++) m[r] /= s; cof(); }
      const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14]; f[o] = X; f[o + 1] = Y; f[o + 2] = Z; if (X < lo[0]) lo[0] = X; if (X > hi[0]) hi[0] = X; if (Y < lo[1]) lo[1] = Y; if (Y > hi[1]) hi[1] = Y; if (Z < lo[2]) lo[2] = Z; if (Z > hi[2]) hi[2] = Z; if (X !== X || Y !== Y || Z !== Z) lo[0] = NaN;
      u[o + 3] = pack(c[0] * a + c[3] * b + c[6] * d, c[1] * a + c[4] * b + c[7] * d, c[2] * a + c[5] * b + c[8] * d);
      if (p.tan) { const e = p.tan[k * 4], g = p.tan[k * 4 + 1], h = p.tan[k * 4 + 2]; u[o + 6] = pack(m[0] * e + m[4] * g + m[8] * h, m[1] * e + m[5] * g + m[9] * h, m[2] * e + m[6] * g + m[10] * h, flip ? -p.tan[k * 4 + 3] : p.tan[k * 4 + 3]); }
    }
    // Recalculate only the blocks touched by a partial edit. A full pose
    // changes every point and invalidates all of the cached bounds.
    if (!only) it.blocks = it.pendingBounds = null;
    else if (n >= 32768) {
      const size = 1024, count = Math.ceil(n / size), dirty = new Uint8Array(count);
      if (!it.blocks || it.blocks.length !== count * 6) {
        const pending = it.pendingBounds;
        it.pendingBounds = null;
        it.blocks = pending?.data ?? new Float32Array(count * 6);
        dirty.fill(1, pending?.next ?? 0);
      }
      if (list) { for (const i of list) dirty[i >> 10] = 1; }

      else dirty.fill(1, start >> 10, Math.ceil(end / size));
      const blocks = it.blocks;
      for (let i = 0; i < count; i++) {
        const base = i * 6;
        if (dirty[i]) measureBlock(f, it, n, blocks, i);
        for (let k = 0; k < 3; k++) {
          lo[k] = i ? Math.min(lo[k],blocks[base+k]) : blocks[base+k];
          hi[k] = i ? Math.max(hi[k],blocks[base+k+3]) : blocks[base+k+3];
        }
      }
    } else for (let k = 0; k < 3; k++) { let a = 1e30, b = -1e30; for (let o = it.v * STRIDE + k, end = o + n * STRIDE; o < end; o += STRIDE) { const v = f[o]; if (v < a) a = v; if (v > b) b = v; } lo[k] = a; hi[k] = b; } it.lo = lo; it.hi = hi;
  }
}
function sample(tr, t) {
  const T = tr.time, n = T.length, w = tr.value.length / n / (tr.how === 'CUBICSPLINE' ? 3 : 1), val = (i, part = 0) => { const o = tr.how === 'CUBICSPLINE' ? (i * 3 + part) * w : i * w; return Array.from(tr.value.subarray(o, o + w)); }, mid = tr.how === 'CUBICSPLINE' ? 1 : 0; if (t <= T[0] || n < 2) return val(0, mid); if (t >= T[n - 1]) return val(n - 1, mid);
  let a = 0, b = n - 1; while (b - a > 1) { const m = a + b >> 1; if (T[m] <= t) a = m; else b = m; } const d = T[b] - T[a], s = d ? (t - T[a]) / d : 0, p = val(a, mid), q = val(b, mid); if (tr.how === 'STEP') return p;
  if (tr.how === 'CUBICSPLINE') { const m0 = val(a, 2), m1 = val(b, 0), s2 = s * s, s3 = s2 * s, r = p.map((v, i) => (2 * s3 - 3 * s2 + 1) * v + (s3 - 2 * s2 + s) * d * m0[i] + (3 * s2 - 2 * s3) * q[i] + (s3 - s2) * d * m1[i]); if (tr.path === 'rotation') { const l = Math.hypot(...r) || 1; return r.map(v => v / l); } return r; }
  if (tr.path !== 'rotation') return p.map((v, i) => v + (q[i] - v) * s); let c = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3], g = 1; if (c < 0) { c = -c; g = -1; } let k0 = 1 - s, k1 = s; if (c < .9995) { const th = Math.acos(c), sn = Math.sin(th); k0 = Math.sin((1 - s) * th) / sn; k1 = Math.sin(s * th) / sn; } const r = p.map((v, i) => v * k0 + q[i] * g * k1), l = Math.hypot(...r) || 1; return r.map(v => v / l);
}
