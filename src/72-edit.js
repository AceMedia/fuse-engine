// ---- for editors: change a loaded model where it lies, find what is under the pointer, and lay lines and handles over the picture
const COS35 = Math.cos(35 * Math.PI / 180), unsure = m => new FuseError('unsupported', m);
const numbers = (a, what, each, many) => {
  if (!a || typeof a !== 'object' || typeof a.length !== 'number') throw unsure(`${what} must be a list of numbers.`); if (a.length % each || many != null && a.length !== many * each) throw unsure(`${what} must hold ${many === 1 ? each + ' numbers' : `${each} numbers for each ${many != null ? 'corner, ' + many * each + ' in all' : 'one'}`}, not ${a.length}.`);
  let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * 0; if (s !== 0) throw unsure(`${what} holds something that is not a number, at ${Array.from(a).findIndex(v => !Number.isFinite(v))}.`); return a;
};
// a node or a mesh by its place in the file, or by the first with that name
const findIn = (list, target, what) => { const i = typeof target === 'number' ? target : list.findIndex(x => x && x.name === target); if (!list[i]) throw unsure(`There is no ${what} called ${target}.`); return i; };

// What an edit asks for, checked before anything is touched. Numbering is the caller's own: `from` leads back to it where corners were split on opening.
function checkMesh(p, d) {
  if (!d || typeof d !== 'object') throw unsure('Say what to change: positions, normals, colours, uvs or indices.'); const now = p.from ? p.given : p.pos.length / 3, r = d.range; let start = 0, count, n = now;
  if (r) { start = r.start; count = r.count; if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 1 || start + count > now) throw unsure(`That range is outside the mesh, which has ${now} corners.`); if (d.indices) throw unsure('A range is for corners only: send indices without one.'); }
  else { if (d.positions) n = numbers(d.positions, 'positions', 3).length / 3; count = n; }
  if (!n) throw unsure('A mesh cannot be emptied: hide its node with setVisible() instead.'); if (d.positions) numbers(d.positions, 'positions', 3, count); if (d.normals) numbers(d.normals, 'normals', 3, count); if (d.uvs) numbers(d.uvs, 'uvs', 2, count);
  if (d.colours) numbers(d.colours, 'colours', d.colours.length === count * 3 ? 3 : 4, count); if (!d.positions && !d.normals && !d.uvs && !d.colours && !d.indices) throw unsure('Say what to change: positions, normals, colours, uvs or indices.');
  let idx = d.indices || null; if (idx) { if (!idx.length || idx.length % 3) throw unsure('indices must hold three numbers for each triangle.'); for (let i = 0; i < idx.length; i++) if (!(idx[i] >= 0 && idx[i] < n) || idx[i] % 1) throw unsure(`indices points at a corner that is not there, at ${i}.`); const was = p.from || p.idx; if (n === now && idx.length === was.length) { let i = 0; while (i < idx.length && idx[i] === was[i]) i++; if (i === idx.length) idx = null; } }
  else if (n !== now) { if (n % 3) throw unsure('Send indices when the number of corners changes.'); idx = Uint32Array.from({ length: n }, (_, i) => i); }
  if (n !== now && (p.joints || p.targets.length)) throw unsure('The number of corners in a skinned or morphing mesh cannot change: open the model again.'); return { start, count, n, idx };
}
// Which corners share a place, and so their shading, and which triangles meet there. Taken from the shape before it is changed, so a hard edge in a file with its own normals stays hard.
function meeting(p) {
  const N = p.pos.length / 3, T = p.idx.length / 3; let g = weld(p.pos, null).idx; if (!p.from) { const k = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const q = pack(p.nrm[i * 3], p.nrm[i * 3 + 1], p.nrm[i * 3 + 2]); k[i * 3] = g[i]; k[i * 3 + 1] = q & 65535; k[i * 3 + 2] = q >>> 16; } g = weld(k, null).idx; }
  let G = 0; for (let i = 0; i < N; i++) if (g[i] >= G) G = g[i] + 1; const sort = (n, of) => { const at = new Uint32Array(G + 1), list = new Uint32Array(n); for (let i = 0; i < n; i++) at[of(i) + 1]++; for (let i = 0; i < G; i++) at[i + 1] += at[i]; const put = at.slice(); for (let i = 0; i < n; i++) list[put[of(i)]++] = i; return { at, list }; };
  return { g, G, tris: sort(T * 3, i => g[p.idx[i]]), all: sort(N, i => g[i]), fn: new Float32Array(T * 3), fresh: false };
}
// normals again, for the corners in `moved` and everything that touches them, or for all. Returns the list of corners whose shading changed, or null for all.
function shadeAgain(p, moved) {
  const { g, G, tris, all, fn, fresh } = p.near, { pos, nrm, idx } = p, T = idx.length / 3, turn = t => { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; fn[t * 3] = uy * vz - uz * vy; fn[t * 3 + 1] = uz * vx - ux * vz; fn[t * 3 + 2] = ux * vy - uy * vx; };
  if (!fresh || !moved) for (let t = 0; t < T; t++) turn(t); p.near.fresh = true; let mark = null; const out = moved ? [] : null;
  if (moved) { mark = new Uint8Array(G); const seen = new Uint8Array(T), met = new Uint8Array(G); for (const v of moved) { const j = g[v]; if (met[j]) continue; met[j] = mark[j] = 1; for (let i = tris.at[j]; i < tris.at[j + 1]; i++) { const t = tris.list[i] / 3 | 0; if (seen[t]) continue; seen[t] = 1; if (fresh) turn(t); for (let k = 0; k < 3; k++) mark[g[idx[t * 3 + k]]] = 1; } } }
  const put = (v, x, y, z) => { const l = Math.hypot(x, y, z); if (l > 0) { nrm[v * 3] = x / l; nrm[v * 3 + 1] = y / l; nrm[v * 3 + 2] = z / l; } }; // a corner with no surface left keeps the way it faced
  for (let j = 0; j < G; j++) {
    if (mark && !mark[j]) continue; const a = tris.at[j], b = tris.at[j + 1]; if (out) for (let i = all.at[j]; i < all.at[j + 1]; i++) out.push(all.list[i]);
    if (!p.from) { let x = 0, y = 0, z = 0; for (let i = a; i < b; i++) { const f = (tris.list[i] / 3 | 0) * 3; x += fn[f]; y += fn[f + 1]; z += fn[f + 2]; } for (let i = all.at[j]; i < all.at[j + 1]; i++) put(all.list[i], x, y, z); continue; }
    for (let i = a; i < b; i++) { const c = tris.list[i], f = (c / 3 | 0) * 3, X = fn[f], Y = fn[f + 1], Z = fn[f + 2], L = Math.hypot(X, Y, Z) || 1; let x = 0, y = 0, z = 0; for (let k = a; k < b && k < a + 64; k++) { const h = (tris.list[k] / 3 | 0) * 3, A = fn[h], B = fn[h + 1], C = fn[h + 2]; if ((X * A + Y * B + Z * C) / (L * (Math.hypot(A, B, C) || 1)) > COS35) { x += A; y += B; z += C; } } put(idx[c], x, y, z); }
  } return out;
}

// ---- the search tree for the pointer: the path tracer's own, on the page's thread, kept in step rather than built again when corners move
const treeCost = T => { let s = 0; for (let o = 0; o < T.nodes.length; o += 8) { const N = T.nodes, a = N[o + 4] - N[o], b = N[o + 5] - N[o + 1], c = N[o + 6] - N[o + 2]; if (a >= 0) s += a * b + b * c + c * a; } return s; };
function refit(T, pos, stride, idx) { // a branch always comes after the one that leads to it, so going backwards does the inside first
  const N = T.nodes, F = T.order; for (let o = N.length - 8; o >= 0; o -= 8) { const r = N[o + 3], n = N[o + 7]; let a = 1e30, b = 1e30, c = 1e30, d = -1e30, e = -1e30, f = -1e30;
    if (r >= 0) for (let q = r * 16, k = 0; k < 2; k++, q += 8) { if (N[q] < a) a = N[q]; if (N[q + 1] < b) b = N[q + 1]; if (N[q + 2] < c) c = N[q + 2]; if (N[q + 4] > d) d = N[q + 4]; if (N[q + 5] > e) e = N[q + 5]; if (N[q + 6] > f) f = N[q + 6]; }
    else for (let i = -r - 1, to = i + n; i < to; i++) for (let k = 0; k < 3; k++) { const v = idx[F[i] * 3 + k] * stride, x = pos[v], y = pos[v + 1], z = pos[v + 2]; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (z < c) c = z; if (z > f) f = z; }
    N[o] = a; N[o + 1] = b; N[o + 2] = c; N[o + 4] = d; N[o + 5] = e; N[o + 6] = f; } return T;
}
const TODO = new Int32Array(128), WHEN = new Float64Array(128);
// the nearest triangle a ray meets between t0 and t1, from either side: { t, triangle } or null
function nearest(T, pos, stride, idx, o, d, t0, t1) {
  const N = T.nodes, F = T.order, [ox, oy, oz] = o, [dx, dy, dz] = d, ix = 1 / (dx || 1e-300), iy = 1 / (dy || 1e-300), iz = 1 / (dz || 1e-300), S = 1 + 1e-7; let best = t1, tri = -1, sp = 0; TODO[sp] = 0; WHEN[sp++] = t0;
  const enter = q => { const a = (N[q] - ox) * ix, b = (N[q + 4] - ox) * ix, c = (N[q + 1] - oy) * iy, e = (N[q + 5] - oy) * iy, f = (N[q + 2] - oz) * iz, g = (N[q + 6] - oz) * iz, lo = Math.max(Math.min(a, b), Math.min(c, e), Math.min(f, g), t0), hi = Math.min(Math.max(a, b), Math.max(c, e), Math.max(f, g), best); return lo <= hi + Math.abs(hi) * 1e-6 ? lo : Infinity; };
  while (sp) {
    if (WHEN[--sp] > best) continue; const n = TODO[sp] * 16; let far = -1, farAt = 0; const A = enter(n), B = enter(n + 8);
    for (const [q, at] of A <= B ? [[n, A], [n + 8, B]] : [[n + 8, B], [n, A]]) {
      if (at === Infinity || at > best) continue; const r = N[q + 3]; if (r >= 0) { if (far < 0) { far = r; farAt = at; } else { TODO[sp] = r; WHEN[sp++] = at; } continue; }
      for (let i = -r - 1, to = i + N[q + 7]; i < to; i++) { const t = F[i], a = idx[t * 3] * stride, b = idx[t * 3 + 1] * stride, c = idx[t * 3 + 2] * stride, ax = pos[a], ay = pos[a + 1], az = pos[a + 2], ex = pos[b] - ax, ey = pos[b + 1] - ay, ez = pos[b + 2] - az, fx = pos[c] - ax, fy = pos[c + 1] - ay, fz = pos[c + 2] - az, hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, g = ex * hx + ey * hy + ez * hz; if (!g) continue; const k = 1 / g, qx = ox - ax, qy = oy - ay, qz = oz - az, u = (qx * hx + qy * hy + qz * hz) * k; if (!(u >= -1e-7 && u <= S)) continue; const rx = qy * ez - qz * ey, ry = qz * ex - qx * ez, rz = qx * ey - qy * ex, v = (dx * rx + dy * ry + dz * rz) * k; if (!(v >= -1e-7 && u + v <= S)) continue; const x = (fx * rx + fy * ry + fz * rz) * k; if (x >= t0 && x < best) { best = x; tri = t; } }
    }
    if (far >= 0) { TODO[sp] = far; WHEN[sp++] = farAt; } // the nearer one was put away last, so it is looked at first
  } return tri < 0 ? null : { t: best, triangle: tri };
}

// ---- places: a matrix as a move, a turn and a size
function untrs(m) {
  const s = [0, 4, 8].map(i => Math.hypot(m[i], m[i + 1], m[i + 2])); if (M.det3(m) < 0) s[0] = -s[0]; const R = [0, 1, 2].map(c => [0, 1, 2].map(r => s[c] ? m[c * 4 + r] / s[c] : +(c === r))), [[a, b, c], [d, e, f], [g, h, i]] = R, tr = a + e + i;
  let q; if (tr > 0) { const k = 2 * Math.sqrt(1 + tr); q = [(f - h) / k, (g - c) / k, (b - d) / k, k / 4]; } else if (a > e && a > i) { const k = 2 * Math.sqrt(1 + a - e - i); q = [k / 4, (d + b) / k, (g + c) / k, (f - h) / k]; } else if (e > i) { const k = 2 * Math.sqrt(1 + e - a - i); q = [(d + b) / k, k / 4, (h + f) / k, (g - c) / k]; } else { const k = 2 * Math.sqrt(1 + i - a - e); q = [(g + c) / k, (h + f) / k, k / 4, (b - d) / k]; }
  const l = Math.hypot(...q) || 1; return { t: [m[12], m[13], m[14]], r: q.map(v => v / l), s };
}
const matrixOf = m => [...numbers(m, 'matrix', 16, 1)];
function placeOf(n, x) { // what a node becomes
  if (!x || typeof x !== 'object') throw unsure('Give 16 numbers, or translation, rotation and scale.'); const m = x.length != null ? x : x.matrix; if (m) { const k = matrixOf(m); return { m: k, ...untrs(k) }; }
  if (!x.translation && !x.rotation && x.scale == null) throw unsure('Give 16 numbers, or translation, rotation and scale.'); const is = n.m ? untrs(n.m) : n, r = x.rotation ? [...numbers(x.rotation, 'rotation', 4, 1)] : [...is.r], l = Math.hypot(...r); if (!l) throw unsure('rotation must be a quaternion: x, y, z, w.');
  return { m: null, t: x.translation ? [...numbers(x.translation, 'translation', 3, 1)] : [...is.t], r: r.map(v => v / l), s: x.scale == null ? [...is.s] : [...numbers(typeof x.scale === 'number' ? [x.scale, x.scale, x.scale] : x.scale, 'scale', 3, 1)] };
}

// ---- what is laid over the picture. This part only keeps the list; the engine draws it.
class Overlay {
  constructor(changed = () => { }) { this.items = new Map; this.changed = changed; this.version = 0; this.old = []; }
  get ids() { return [...this.items.keys()]; }
  set(id, d) {
    if (!d || typeof d !== 'object') throw unsure('Say what to draw: lines, points or triangles.'); const take = (k, each) => d[k] && d[k].length ? Float32Array.from(numbers(d[k], k, each)) : null, c = numbers(d.colour || [1, 1, 1, 1], 'colour', d.colour && d.colour.length === 3 ? 3 : 4), depth = d.depth || 'test', size = (v, or) => { if (v == null) return or; if (!(v > 0 && v < 1e4)) throw unsure('width and size are in pixels, above 0.'); return v; }; if (depth !== 'test' && depth !== 'always') throw unsure("depth is 'test' or 'always'.");
    if (c.length < 3) throw unsure('colour is [r, g, b, a].'); const it = { triangles: take('triangles', 9), lines: take('lines', 6), points: take('points', 3), colour: [c[0], c[1], c[2], c[3] ?? 1], width: size(d.width, 1), size: size(d.size, 6), depth, matrix: d.matrix ? matrixOf(d.matrix) : null, card: null }; this.shelve(id); this.items.set(id, it); this.touch(); return this;
  }
  remove(id) { if (!this.items.has(id)) return false; this.shelve(id); this.items.delete(id); this.touch(); return true; }
  clear() { if (!this.items.size) return; for (const id of this.ids) this.shelve(id); this.items.clear(); this.touch(); }
  shelve(id) { const it = this.items.get(id); if (it && it.card) this.old.push(it.card); }
  touch() { this.version++; this.changed(); }
}

const EDIT = {
  // Edits are taken at once. While a finished picture is being drawn they wait for it, so it is all of one shape.
  edit(fn, copy) { if (this.dead) this.check(); if (!this.flat) throw new FuseError('bad-file', 'Open a model first.'); if (this.busy) { const flat = this.flat; if (copy) copy(); this.later.push(() => { if (this.flat === flat) fn(); }); } else fn(); },
  catchUp() { for (const f of this.later.splice(0)) try { if (!this.dead) f(); } catch (e) { this.emit('error', e); } },
  // the card has the new shape: everything worked out from the old one is out of date, but nothing is worked out again until it is wanted
  altered(lines) {
    const { m, flat } = this; this.geometry++; this.editedAt = performance.now(); this.info.bounds = flat.bounds; this.info.triangles = flat.triangles; this.info.vertices = flat.vertices; if (m) { m.parts = null; m.inKey = null; if (lines && m.lines) { m.linesOld = true; if (this.mode !== 'wireframe' || lines === 'now') this.settle(); else { clearTimeout(this.settling); this.settling = setTimeout(() => { if (!this.busy && this.settle()) this.touch(); }, 250); } } } this.touch();
  },
  // the list of edges is slow to make, so while a mesh is being shaped the old one is kept until the hand stops
  settle() { const m = this.m; if (!m || !m.linesOld) return false; m.linesOld = false; this.g.free(m.lines, m.lineVao); m.lines = null; return true; },
  get onCard() { return !this.lost && !this.gl.isContextLost() && this.m; },
  sendCorners(from, to) { const { gl, m, flat } = this; gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, from * STRIDE * 4, flat.u, from * STRIDE, (to - from) * STRIDE); },
  sendOrder(from, count) { const { gl, m, flat } = this; flat.indexChanged = false; gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, from * 4, flat.idx, from, count); },
  sendAll() { const { g, gl, m, flat } = this; flat.indexChanged = false; gl.bindVertexArray(null); for (const [kind, b, d] of [[gl.ARRAY_BUFFER, m.vbo, flat.buf], [gl.ELEMENT_ARRAY_BUFFER, m.ibo, flat.idx]]) { gl.bindBuffer(kind, b); gl.bufferData(kind, d, gl.DYNAMIC_DRAW); const h = g.held.get(b); if (h) { g.bytes += d.byteLength - h.bytes; h.bytes = d.byteLength; } } },

  updateMesh(target, data) {
    let mesh, p; const find = () => { const flat = this.flat, all = flat.model.meshes; mesh = findIn(all, target, 'mesh'); const prims = all[mesh].prims, k = data && data.part != null ? data.part : prims.length > 1 ? -1 : 0; p = prims[k]; if (!p) throw unsure(prims.length > 1 ? `${all[mesh].name} has ${prims.length} parts, one for each material: say which with part, from 0.` : `${all[mesh].name} has no part ${k}.`); if (!flat.items.some(it => it.prim === p)) throw unsure(`${all[mesh].name} is not used in this scene.`); return checkMesh(p, data); };
    if (this.dead || !this.flat) return this.edit(() => { }); find(); this.edit(() => this.reshape(p, data, find()), () => { data = { ...data, range: data.range && { ...data.range } }; for (const k of ['positions', 'normals', 'colours', 'uvs', 'indices']) if (data[k]) data[k] = data[k].slice(); });
  },
  reshape(p, d, { start, count, n, idx }) {
    const flat = this.flat, mine = flat.items.filter(it => it.prim === p), whole = count === n, mt = flat.materials[p.material] || MATERIAL(), wants = q => q.uv && mt.tex.normal && !mt.objectNormals, four = c => { const w = c.length / count; if (w === 4) return c; const o = new Float32Array(count * 4).fill(1); for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) o[i * 4 + k] = c[i * 3 + k]; return o; };
    if (!p.own) { for (const k of ['pos', 'nrm', 'uv', 'col', 'tan']) if (p[k]) p[k] = Float32Array.from(p[k]); p.own = true; } // the first edit takes a copy: the lists may be shared with another mesh
    if (idx) { // another set of triangles: made afresh, as when it was opened
      const same = n === (p.from ? p.given : p.pos.length / 3), was = (a, w) => { if (!a || !same) return null; if (!p.from) return a; const o = new Float32Array(n * w); for (let i = 0; i < p.from.length; i++) for (let k = 0; k < w; k++) o[p.from[i] * w + k] = a[i * w + k]; return o; };
      let q = { ...p, pos: d.positions ? Float32Array.from(d.positions) : was(p.pos, 3), nrm: d.normals ? Float32Array.from(d.normals) : null, uv: d.uvs ? Float32Array.from(d.uvs) : was(p.uv, 2), uv1: was(p.uv1, 2), col: d.colours ? Float32Array.from(four(d.colours)) : was(p.col, 4), tan: null, idx: Uint32Array.from(idx), from: null, near: null, tree: null };
      if (!q.nrm) q = p.joints || p.targets.length ? { ...q, nrm: normalsFor(q.pos, q.idx) } : { ...facet(q), from: q.idx, given: n }; if (wants(q)) q.tan = tangentsFor(q); let nv = 0, ni = 0; for (const it of flat.items) { const x = it.prim === p ? q : it.prim; nv += x.pos.length / 3; ni += x.idx.length; } if (nv > 2e7 || ni > 3e7) throw new FuseError('too-big', 'That would make the model too big: the limit is ten million triangles.');
      const fits = q.pos.length === p.pos.length && q.idx.length === p.idx.length; Object.assign(p, q); if (p.faced) outward(p); if (fits) for (const it of mine) { flat.u.fill(0, it.v * STRIDE, (it.v + it.n) * STRIDE); flat.join(it); flat.dress(it); } else flat.relay(p); flat.again(mine); for (const it of mine) it.tree = null;
      if (this.onCard) if (fits) for (const it of mine) { this.sendCorners(it.v, it.v + it.n); this.sendOrder(it.i, it.count); } else this.sendAll(); this.altered('now'); return;
    }
    // the same triangles: only the numbers change
    const N = p.pos.length / 3, F = p.from; let moved = null; if (!whole) { moved = []; if (F) { for (let i = 0; i < N; i++) if (F[i] >= start && F[i] < start + count) moved.push(i); } else for (let i = start; i < start + count; i++) moved.push(i); }
    if (d.positions && !d.normals && !p.near) p.near = meeting(p); const put = (a, s, w) => { if (!F) { a.set(s, start * w); return; } const go = i => { const j = (F[i] - start) * w; for (let k = 0; k < w; k++) a[i * w + k] = s[j + k]; }; if (moved) moved.forEach(go); else for (let i = 0; i < N; i++) go(i); };
    if (d.positions) { put(p.pos, d.positions, 3); if (p.tree) p.tree.old = true; } if (d.uvs) put(p.uv ||= new Float32Array(N * 2), d.uvs, 2); if (d.colours) put(p.col ||= new Float32Array(N * 4).fill(1), four(d.colours), 4);
    if (d.normals) { put(p.nrm, d.normals, 3); if (p.near) if (p.from) p.near.fresh = false; else p.near = null; } else if (d.positions) moved = shadeAgain(p, moved && moved.length * 2 < N ? moved : null);
    if (whole && (p.tan || wants(p)) && p.uv && (d.positions || d.normals || d.uvs)) p.tan = tangentsFor(p); if (moved && !moved.length) return; // a corner no triangle uses
    let lo = 0, hi = N; if (moved) { lo = N; hi = 0; for (const v of moved) { if (v < lo) lo = v; if (v >= hi) hi = v + 1; } } for (const it of mine) if (d.uvs || d.colours) flat.dress(it, moved); flat.again(mine, moved); if (this.onCard) for (const it of mine) this.sendCorners(it.v + lo, it.v + hi); this.altered(d.positions ? 'soon' : null);
  },

  setTransform(target, to) {
    if (this.dead || !this.flat) return this.edit(() => { }); const N = this.flat.model.nodes, i = findIn(N, target, 'node'); placeOf(N[i], to); this.edit(() => {
      const flat = this.flat; Object.assign(N[i], placeOf(N[i], to)); const under = flat.under(i), mine = flat.items.filter(it => { const s = N[it.node].skin; return under.has(it.node) || s >= 0 && flat.model.skins[s] && flat.model.skins[s].joints.some(j => under.has(j)); }); flat.pose(...flat.last, new Set(mine)); this.fileLights(); if (!mine.length) { this.touch(); return; }
      if (this.onCard) { const { gl, m } = this; if (flat.indexChanged) for (const it of mine) this.sendOrder(it.i, it.count); for (const it of mine) this.sendCorners(it.v, it.v + it.n); const O = this.turns(); if (O.length) { gl.bindTexture(gl.TEXTURE_2D, m.mat); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, m.turnAt, 1024, O.length / 4096, gl.RGBA, gl.FLOAT, O); } } this.altered(null);
    }, () => { to = to.length != null ? [...to] : JSON.parse(JSON.stringify(to, (k, v) => ArrayBuffer.isView(v) ? [...v] : v)); });
  },
  setVisible(target, on = true) {
    if (this.dead || !this.flat) return this.edit(() => { }); const i = findIn(this.flat.model.nodes, target, 'node'); this.edit(() => {
      const flat = this.flat, n = flat.model.nodes[i]; if (!!n.hidden === !on) return; n.hidden = !on; const mine = flat.items.filter(it => !!it.hidden !== flat.hides(it.node)); for (const it of mine) { it.hidden = !it.hidden; flat.join(it); if (this.onCard) this.sendOrder(it.i, it.count); } this.fileLights(); if (mine.length) this.altered('now'); else this.touch();
    });
  },

  // ---- between the page and the scene. x and y are CSS pixels from the canvas's top left corner.
  sight() { // the camera as the live view last had it, and how much of its picture the canvas shows: Stylised is drawn in big dots, and the last row may be cut
    const c = this.canvas, W = c.width || 1, H = c.height || 1, cell = this.mode === 'stylised' ? Math.max(1, Math.round(H / this.options.stylised.rows)) : 1, w = Math.ceil(W / cell), h = Math.ceil(H / cell), o = this.options; return { cam: this.view(this.camera, w, h, this.flat && o.floor && this.mode !== 'wireframe' ? this.floorAt(o)[0] : null), kx: W / cell / w, ky: H / cell / h, w: c.clientWidth || W, h: c.clientHeight || H };
  },
  unproject(x, y) {
    const { cam, kx, ky, w, h } = this.sight(), a = 2 * x / w * kx - 1, b = 2 * (1 - y / h) * ky - 1, m = cam.m, X = cam.ox + a * cam.hw, Y = cam.oy + b * cam.hh, off = k => m[k] * X + m[4 + k] * Y; if (cam.flat) { const n = cam.near; return { origin: [0, 1, 2].map(k => cam.eye[k] + off(k) + cam.fwd[k] * n), direction: V.norm(cam.fwd) }; } return { origin: [...cam.eye], direction: V.norm([0, 1, 2].map(k => off(k) + cam.fwd[k])) };
  },
  project(point) {
    const { cam, kx, ky, w, h } = this.sight(), v = M.point(cam.V, numbers(point, 'point', 3, 1)), z = -v[2], s = cam.flat ? 1 : z || 1e-12, a = (v[0] / s - cam.ox) / cam.hw, b = (v[1] / s - cam.oy) / cam.hh, x = (a + 1) / 2 / kx * w, y = (1 - (b + 1) / 2 / ky) * h; return { x, y, distance: z, seen: (cam.flat || z > 0) && x >= 0 && y >= 0 && x <= w && y <= h };
  },
  pick(x, y) {
    if (this.dead || !this.flat) return null; const flat = this.flat, { cam } = this.sight(), { origin: O, direction: D } = this.unproject(x, y), k = V.dot(D, cam.fwd), t0 = cam.flat ? 0 : cam.near / k, inf = this.camera.far ? (this.camera.far - (cam.flat ? cam.near : 0)) / k : 1e30, list = []; let best = null;
    for (const it of flat.items) { if (it.hidden) continue; let a = t0, b = inf; for (let j = 0; j < 3; j++) { const i = 1 / (D[j] || 1e-300), p = (it.lo[j] - O[j]) * i, q = (it.hi[j] - O[j]) * i; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } if (a <= b + Math.abs(b) * 1e-6) list.push([a, it]); } list.sort((p, q) => p[0] - q[0]);
    for (const [at, it] of list) { if (best && at > best.t) break; const h = this.pickIn(it, O, D, t0, best ? best.t : inf); if (h) best = { ...h, it }; } if (!best) return null;
    const { it, t, triangle } = best, c = [0, 1, 2].map(i => { const o = (it.v + it.prim.idx[triangle * 3 + i]) * STRIDE; return [flat.f[o], flat.f[o + 1], flat.f[o + 2]]; }), N = V.norm(V.cross(V.sub(c[1], c[0]), V.sub(c[2], c[0]))), n = flat.model.nodes[it.node]; return { node: it.node, mesh: n.mesh, part: flat.model.meshes[n.mesh].prims.indexOf(it.prim), triangle, position: V.add(O, V.mul(D, t)), normal: it.flipped ? V.mul(N, -1) : N, distance: t };
  },
  // Each mesh has one tree in its own space, shared by every node that shows it. A mesh that bends has one for each node, where its corners are now.
  pickIn(it, O, D, t0, t1) {
    const flat = this.flat, p = it.prim, n = flat.model.nodes[it.node], bends = p.targets.length || n.skin >= 0 && p.joints, own = bends ? it : p, pos = bends ? flat.f.subarray(it.v * STRIDE, (it.v + it.n) * STRIDE) : p.pos, S = bends ? STRIDE : 3; let q = own.tree; if (bends && q && q.at !== this.geometry) q.old = true;
    if (q && q.old) { refit(q.T, pos, S, p.idx); q.old = false; if (treeCost(q.T) > q.cost * 2.5) q = null; } if (!q) { const T = buildTree(pos, S, p.idx, STACK); q = own.tree = { T, cost: treeCost(T), old: false }; } q.at = this.geometry;
    if (bends) return nearest(q.T, pos, S, p.idx, O, D, t0, t1); const W = flat.world[it.node], size = Math.max(Math.abs(W[0]) + Math.abs(W[1]) + Math.abs(W[2]), 1e-30); if (Math.abs(M.det3(W)) < size ** 3 * 1e-18) return null; const I = M.inv(W); return nearest(q.T, pos, S, p.idx, M.point(I, O), [0, 1, 2].map(k => I[k] * D[0] + I[4 + k] * D[1] + I[8 + k] * D[2]), t0, t1);
  },

  // ---- the overlay, drawn at the canvas's own size on a layer of its own, then laid over whatever mode is showing. The layer is kept while nothing in it changes.
  drawOverlay() {
    const { g, gl, m, flat, canvas: c, overlay: all } = this, free = k => { if (k.g === g) g.free(...k.held); }; all.old.splice(0).forEach(free); if (!all.items.size || !m) { this.overDirty = false; return; } if (!g.ready('over') || !g.ready('shadow')) { this.overDirty = true; return; }
    const w = c.width, h = c.height; let L = this.layer; if (!L || L.g !== g || L.w !== w || L.h !== h) { if (L) free(L); const s = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES), ms = s && s.length ? Math.min(4, s[0]) : 0, t = g.tex2(w, h, gl.RGBA8, 0, 0, null, gl.LINEAR), d = g.rb(w, h, gl.DEPTH_COMPONENT24, ms, 4), r = g.rb(w, h, gl.RGBA8, ms, 4), draw = g.fbo([r], d), out = g.fbo([t]); L = this.layer = { g, w, h, t, draw, out, held: [t, d, r, draw, out], key: '', shape: '' }; }
    const { cam, kx, ky } = this.sight(), span = cam.far - cam.near, [n, f] = cam.flat ? [cam.near - span * 4, cam.far + span * 4] : [this.camera.near ? cam.near : Math.min(cam.near, cam.far * 2e-4), this.camera.far ? cam.far : cam.far * 20], P = M.proj(cam.hw, cam.hh, cam.ox, cam.oy, n, f, cam.flat); for (let i = 0; i < 4; i++) { const v = i * 4; P[v] = P[v] / kx + P[v + 3] * (1 / kx - 1); P[v + 1] = P[v + 1] / ky + P[v + 3] * (1 / ky - 1); }
    const VP = M.mul(P, cam.V), shape = this.geometry + ' ' + VP.join(), key = shape + ' ' + all.version; if (key !== L.key) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, L.draw); gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); const list = [...all.items.values()];
      if (L.shape !== shape && list.some(i => i.depth === 'test')) { L.shape = shape; gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); g.set(g.use('shadow'), { uVP: VP, uMat: m.mat, uTexC: m.colours, uTexN: m.sizes, uSeed: 0 }); gl.bindVertexArray(m.vao); if (flat.solidCount) gl.drawElements(gl.TRIANGLES, flat.solidCount, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); } // glass hides nothing
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const q = g.use('over'), dot = w / (c.clientWidth || w), srgb = v => { v = clamp(v, 0, 1); return v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055; };
      for (const it of list) { if (!it.card || it.card.g !== g) it.card = this.overlayOnCard(it); const a = clamp(it.colour[3], 0, 1), test = it.depth === 'test'; test ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST); g.set(q, { uVP: it.matrix ? M.mul(VP, it.matrix) : VP, uHalf: [w / 2, h / 2], uNear: !test ? 0 : cam.flat ? 2e-4 : 2e-3, uCol: [...it.colour.slice(0, 3).map(v => srgb(v) * a), a] }); for (const { kind, vao, n } of it.card.sets) { g.set(q, { uKind: kind, uWide: (kind === 2 ? it.size : it.width) * dot / 2 }); gl.bindVertexArray(vao); if (kind) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); else gl.drawArrays(gl.TRIANGLES, 0, n); } }
      gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, L.draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, L.out); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); L.key = key; }
    g.flat(null, w, h); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); g.set(g.use('copy'), { uC: L.t, uBox: [0, 0, 1, 1] }); g.tri(); gl.disable(gl.BLEND); this.overDirty = false;
  },
  overlayOnCard(it) {
    const { g, gl } = this, card = { g, held: [], sets: [] }; for (const [kind, d, each] of [[0, it.triangles, 3], [1, it.lines, 6], [2, it.points, 3]]) { if (!d) continue; const vao = g.hold('VertexArray', gl.createVertexArray(), 0), b = g.hold('Buffer', gl.createBuffer(), d.byteLength); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); for (const i of kind ? [0, 1] : [0]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, each * 4, kind === 1 ? i * 12 : 0); gl.vertexAttribDivisor(i, kind ? 1 : 0); } gl.bindVertexArray(null); card.held.push(vao, b); card.sets.push({ kind, vao, n: d.length / each }); } return card;
  }
};
Object.defineProperties(Engine.prototype, Object.getOwnPropertyDescriptors(EDIT));
Object.assign(Flat.prototype, {
  hides(i) { const N = this.model.nodes; for (let k = i; k >= 0; k = N[k].parent) if (N[k].hidden) return true; return false; },
  under(i) { const N = this.model.nodes, s = new Set, go = k => { if (!N[k] || s.has(k)) return; s.add(k); N[k].children.forEach(go); }; go(i); return s; },
  // some objects again, where they are now; only: the corners that changed
  again(items, only) { const L = this.stand(...this.last); for (const it of items) this.place(it, this.world, L[it.node].w, only); this.measure(); },
  // one mesh has grown or shrunk: a new list, with everything else copied across as it is
  relay(p) {
    const { f, idx, items } = this, was = items.map(it => [it.v, it.i]); let nv = 0, ni = 0; for (const it of items) { it.v = nv; it.i = ni; it.n = it.prim.pos.length / 3; it.count = it.prim.idx.length; nv += it.n; ni += it.count; } this.vertices = nv; this.triangles = ni / 3; this.buf = new ArrayBuffer(nv * STRIDE * 4); this.f = new Float32Array(this.buf); const U = this.u = new Uint32Array(this.buf), u = new Uint32Array(f.buffer), I = this.idx = new Uint32Array(ni);
    items.forEach((it, k) => { if (it.prim === p) { this.join(it); this.dress(it); return; } const [v, i] = was[k], by = it.v - v; U.set(u.subarray(v * STRIDE, (v + it.n) * STRIDE), it.v * STRIDE); for (let j = 0; j < it.count; j++) I[it.i + j] = idx[i + j] + by; }); this.solidCount = items.filter(i => !i.clear).reduce((s, i) => s + i.count, 0);
  }
});
