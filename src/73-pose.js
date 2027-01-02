// ---- whole poses: many nodes placed at once, and characters bent by their bones on the graphics card.
// The card writes the bent corners into the same list everything is drawn from, so every mode shows them with no program of its own. The page's own copy is then `late`; it is brought up to date only when something needs it: Rendered, pick(), or an edit of the mesh.
const bonesOf = (d, n) => { // four bones and four shares for each corner, checked
  if (d.joints == null && d.weights == null) return null; if (!d.joints || !d.weights) throw unsure('joints and weights go together: four of each for every corner.'); numbers(d.joints, 'joints', 4, n); numbers(d.weights, 'weights', 4, n);
  for (let i = 0; i < d.joints.length; i++) { if (!(d.joints[i] >= 0 && d.joints[i] < 65536) || d.joints[i] % 1) throw unsure(`joints must be whole numbers from 0, at ${i}.`); if (d.weights[i] < 0) throw unsure(`weights must be 0 or more, at ${i}.`); } return { joints: Uint16Array.from(d.joints), weights: Float32Array.from(d.weights) };
};
const fitsBones = (mesh, skin, name) => { let most = -1; for (const p of mesh.prims) { if (!p.joints || !p.weights) throw unsure(`${mesh.name} has no joints and weights, so ${name} cannot bend it.`); for (let i = 0; i < p.joints.length; i++) if (p.weights[i] > 0 && p.joints[i] > most) most = p.joints[i]; } if (most >= skin.joints.length) throw unsure(`${mesh.name} counts on joint ${most}, and ${name} has ${skin.joints.length}.`); };
const matricesIn = (list, n) => { if (list && list.length === n && n && typeof list[0] === 'object') { const o = new Float32Array(n * 16); list.forEach((m, i) => o.set(numbers(m, `matrix ${i}`, 16, 1), i * 16)); return o; } if (list && list.length !== n * 16) throw unsure(`There must be 16 numbers for each of ${n} joints, ${n * 16} in all, not ${list.length}.`); return Float32Array.from(numbers(list, 'matrices', 16)); };

Object.assign(Engine.prototype, {
  // A set of bones. joints: how many, or the nodes that are the bones. inverse: 16 numbers for each, from the mesh's space to the bone's at rest; without it they count as nothing
  addSkin(d) {
    const flat = this.opened(), N = flat.model.nodes; if (!d || typeof d !== 'object') throw unsure('A skin needs joints: how many, or a list of nodes.'); const j = d.joints, list = Number.isInteger(j) && j > 0 && j <= 65536 ? new Array(j).fill(-1) : Array.isArray(j) && j.length ? j.map(t => findIn(N, t, 'node')) : null; if (!list) throw unsure('joints is how many bones there are, or a list of nodes.');
    const inv = d.inverse == null ? null : matricesIn(d.inverse, list.length), i = putIn(flat.model.skins, null); flat.model.skins[i] = { joints: list, inverse: inv, name: d.name != null ? String(d.name) : `Skin ${i + 1}` }; return i;
  },
  removeSkin(target) { const flat = this.opened(), S = flat.model.skins, i = findIn(S, target, 'skin'); if (flat.model.nodes.some(n => !n.gone && n.skin === i)) throw unsure(`${S[i].name || 'That skin'} is in use: take it off its nodes first, with setNode(node, { skin: null }).`); flat.dropSkin(i); },
  // Many nodes placed as one change. list: [[node, matrix or { translation, rotation, scale }], ...]
  setTransforms(list) {
    if (this.dead || !this.flat) return this.edit(() => { });
    if (!this.busy) this.arrange();
    if (!list || typeof list[Symbol.iterator] !== 'function') throw unsure('Give a list of pairs: [[node, matrix], ...].');
    const N = this.flat.model.nodes, all = [], ids = [];
    for (const p of list) {
      if (!p || p.length !== 2) throw unsure('Give a list of pairs: [[node, matrix], ...].');
      const i = findIn(N, p[0], 'node'), to = p[1], checked = placeOf(N[i], to);
      // A complete pose can use its checked snapshot even if the same
      // node appears twice. Resolve relative edits in order at commit.
      if (checked.m || to.translation && to.rotation && to.scale != null) all.push(i, checked, null);
      else all.push(i, null, this.busy ? JSON.parse(JSON.stringify(to, (k, v) => ArrayBuffer.isView(v) ? [...v] : v)) : to);
    }
    if (!all.length) return;
    this.edit(() => {
      this.arrange();
      for (let j = 0; j < all.length; j += 3) {
        const i = all[j], n = N[i];
        if (n.gone) continue;
        const pose = all[j + 1] || placeOf(n, all[j + 2]);
        n.m = pose.m; n.t = pose.t; n.r = pose.r; n.s = pose.s;
        ids.push(i);
      }
      if (ids.length) this.movedNodes(ids, true);
    });
  },
  // Every bone of a character at once. target: the node that shows it, or { skin } for all that wear that skin. matrices: 16 numbers for each joint, where it is now as seen from the node; null gives the bones back to their nodes, or to rest
  setPose(target, matrices) {
    if (this.dead || !this.flat) return this.edit(() => { }); if (!this.busy) this.arrange(); const { nodes: N, skins: S } = this.flat.model; let ids; if (target && typeof target === 'object') { const k = findIn(S, target.skin, 'skin'); ids = N.map((n, i) => i).filter(i => !N[i].gone && N[i].skin === k && N[i].mesh >= 0); if (!ids.length) throw unsure('No node wears that skin yet.'); } else { ids = [findIn(N, target, 'node')]; if (!(N[ids[0]].skin >= 0 && S[N[ids[0]].skin])) throw unsure(`${N[ids[0]].name || 'That node'} has no skin, so it has no bones to pose.`); }
    const M0 = matrices == null ? null : matricesIn(matrices, S[N[ids[0]].skin].joints.length);
    this.edit(() => { this.arrange(); ids = ids.filter(i => !N[i].gone && N[i].skin >= 0 && (!M0 || S[N[i].skin].joints.length * 16 === M0.length)); for (const i of ids) N[i].posed = M0; const mine = this.flat.items.filter(it => ids.includes(it.node)); if (mine.length) this.reposed(mine, true); });
  },
  // Objects whose places or bones have changed. quick: skinned ones may go to the card from now on
  reposed(mine, quick, roots = false) {
    const flat = this.flat, { m } = this; let first = false; if (quick && this.onCard && flat.card) for (const it of mine) if (!it.byCard && flat.canFold(it)) it.byCard = first = true;
    if (roots) {
      for (const it of mine) flat.place(it, flat.world, flat.model.nodes[it.node].w);
      flat.measure();
    } else flat.pose(...flat.last, new Set(mine));
    if (this.onCard) {
      const turned = flat.indexChanged;
      // Adjacent moving parts share one upload. Never cross a gap or a card-owned pose.
      let from = 0, to = 0;
      for (const it of mine) {
        if (turned) this.sendOrder(it.i, it.count);
        if (it.late || !it.n) continue;
        if (it.v !== to) {
          if (to > from) this.sendCorners(from, to);
          from = it.v;
        }
        to = it.v + it.n;
      }
      if (to > from) this.sendCorners(from, to);
      const O = this.turns(); if (O.length) { const { gl } = this; gl.bindTexture(gl.TEXTURE_2D, m.mat); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, m.turnAt, 1024, O.length / 4096, gl.RGBA, gl.FLOAT, O); } }
    const keep = m && !first && mine.every(it => it.byCard || it.batch) ? m.parts : null; this.altered(null); if (keep) m.parts = keep; // things that move are never left out of the list of parts, so it still holds
  },
  // a mesh at rest with its bones, as the card reads it. Shared by every node that shows it
  restOf(p) {
    const { g, gl, m } = this, was = (m.rests ||= new Map).get(p); if (was && was.rev === p.rev && was.tan === p.tan) return was; if (was) g.free(...was.held); const n = p.pos.length / 3, W = 16, f = new Float32Array(n * W), u = new Uint32Array(f.buffer), h = new Uint16Array(f.buffer);
    for (let i = 0; i < n; i++) { const o = i * W; for (let k = 0; k < 3; k++) f[o + k] = p.pos[i * 3 + k]; u[o + 3] = pack(p.nrm[i * 3], p.nrm[i * 3 + 1], p.nrm[i * 3 + 2]); if (p.uv) { f[o + 4] = p.uv[i * 2]; f[o + 5] = p.uv[i * 2 + 1]; } if (p.tan) u[o + 6] = pack(p.tan[i * 4], p.tan[i * 4 + 1], p.tan[i * 4 + 2], p.tan[i * 4 + 3]); let c = 0xffffffff; if (p.col) { c = 0; for (let j = 0; j < 4; j++) c |= Math.round(clamp(p.col[i * 4 + j], 0, 1) * 255) << j * 8; } u[o + 7] = c; if (p.uv1) { f[o + 8] = p.uv1[i * 2]; f[o + 9] = p.uv1[i * 2 + 1]; } for (let k = 0; k < 4; k++) { h[(o + 10) * 2 + k] = p.joints[i * 4 + k]; f[o + 12 + k] = p.weights[i * 4 + k]; } }
    const vao = g.hold('VertexArray', gl.createVertexArray(), 0), b = g.hold('Buffer', gl.createBuffer(), f.byteLength), S = W * 4; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW); const F = (i, k, at) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, S, at * 4); }, I = (i, k, at, t) => { gl.enableVertexAttribArray(i); gl.vertexAttribIPointer(i, k, t, S, at * 4); }; F(0, 3, 0); I(1, 1, 3, gl.UNSIGNED_INT); F(2, 2, 4); I(3, 1, 6, gl.UNSIGNED_INT); I(4, 1, 7, gl.UNSIGNED_INT); F(5, 2, 8); I(6, 4, 10, gl.UNSIGNED_SHORT); F(7, 4, 12); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const r = { held: [vao, b], vao, rev: p.rev, tan: p.tan }; m.rests.set(p, r); return r;
  },
  // Bend what is waiting, just before it is drawn. A hidden character waits until it is shown.
  bend() {
    const { g, gl, m, flat } = this; if (m) m.asked ||= []; if (!m || !flat || !flat.waiting || !flat.waiting.size) return; const list = flat.items.filter(it => flat.waiting.has(it) && !it.hidden); if (!list.length) return; for (const it of list) flat.waiting.delete(it); if (flat.indexChanged) this.sendOrder(0, flat.idx.length);
    const EACH = 341, count = list.reduce((s, it) => s + it.bones.length + 1, 0), rows = Math.ceil(count / EACH), T = new Float32Array(rows * EACH * 12); let at = 0; for (const it of list) { it.boneAt = at; for (const b of [it.base, ...it.bones]) { const o = at++ * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) T[o + r * 4 + c] = b[c * 4 + r]; } }
    if (!m.boneT || m.boneRows < rows) { g.free(m.boneT); m.boneRows = Math.max(rows, 4); m.boneT = g.tex2(EACH * 3, m.boneRows, gl.RGBA32F, 0, 0, null); } this.plainDots(); gl.bindTexture(gl.TEXTURE_2D, m.boneT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, EACH * 3, rows, gl.RGBA, gl.FLOAT, T);
    const rests = list.map(it => this.restOf(it.prim)), q = g.use('bend'); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.enable(gl.RASTERIZER_DISCARD); g.set(q, { uBones: m.boneT }); list.forEach((it, i) => { gl.bindVertexArray(rests[i].vao); g.set(q, { uFrom: it.boneAt, uCount: it.bones.length, uTurned: it.flipped ? -1 : 1, uMatNo: it.material, uObjNo: it.object }); gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, 0, m.vbo, it.v * STRIDE * 4, it.n * STRIDE * 4); const ask = gl.createQuery(); gl.beginQuery(gl.TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN, ask); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, it.n); gl.endTransformFeedback(); gl.endQuery(gl.TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN); m.asked.push([ask, it.n]); });
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.disable(gl.RASTERIZER_DISCARD); gl.bindVertexArray(null);
  },
  // Did the card write every corner it was asked to? Some drivers stop after a while and raise no error (Mesa over Direct3D 12 does, after 128 goes). One question for each mesh: that driver falls over when one spans many. The page then does the bending from there on. Gives whether an answer is still awaited.
  bentWell() {
    const { gl, m, flat } = this; if (!m || !m.asked) return false;
    while (m.asked.length && gl.getQueryParameter(m.asked[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [q, want] = m.asked.shift(), short = gl.getQueryParameter(q, gl.QUERY_RESULT) < want; gl.deleteQuery(q); if (short) { this.bendHere(); return false; } } return m.asked.length > 0;
  },
  bendHere() { const { gl, m, flat } = this; this.noBend = true; flat.card = false; for (const [q] of m.asked) gl.deleteQuery(q); m.asked = []; flat.freshen(); if (flat.waiting) flat.waiting.clear(); for (const it of flat.items) if (it.byCard) { it.byCard = false; this.sendCorners(it.v, it.v + it.n); } this.altered(null); },
  // before a finished picture: bent, and known to be
  async bentFirst(stop) { this.bend(); if (this.bentWell()) { await this.g.done(); for (let i = 0; i < 500 && this.bentWell(); i++) { await new Promise(k => setTimeout(k, 0)); stop(); } } },
  // everything is about to be sent from the page's copy, so what the card had bent must be bent again
  bendAgain() { const { flat, m } = this; if (!flat.waiting) return; for (const it of flat.items) if (it.late) flat.waiting.add(it); if (m && m.rests) { const worn = new Set(flat.items.map(it => it.prim)); for (const [p, r] of m.rests) if (!worn.has(p)) { this.g.free(...r.held); m.rests.delete(p); } } }
});
Object.assign(Flat.prototype, {
  canFold(it) { const n = this.model.nodes[it.node], p = it.prim; return n.skin >= 0 && !!this.model.skins[n.skin] && !!p.joints && !!p.weights && !p.targets.length && !(this.materials[it.material] || {}).volume; },
  // where each joint has taken its corners: 16 numbers for each
  jointsOf(it) {
    const n = this.model.nodes[it.node], sk = this.model.skins[n.skin], W = this.world, own = n.posed; return sk.joints.map((j, k) => { const inv = sk.inverse && sk.inverse.subarray(k * 16, k * 16 + 16); if (own) { const p = M.mul(W[it.node], own.subarray(k * 16, k * 16 + 16)); return inv ? M.mul(p, inv) : p; } return j < 0 ? W[it.node] : inv ? M.mul(W[j], inv) : W[j]; });
  },
  // is a character placed by its own node (posed here, or with bones that are not nodes), or by its joints alone, as in a glTF?
  byNode(n) { return !!n.posed || this.model.skins[n.skin].joints[0] < 0; },
  turnOver(it, flip) { if (flip === !!it.flipped) return; it.flipped = flip; if (it.hidden) return; for (let k = it.i; k < it.i + it.count; k += 3) { const t = this.idx[k + 1]; this.idx[k + 1] = this.idx[k + 2]; this.idx[k + 2] = t; } this.indexChanged = true; },
  // a pose for the card: the matrices, and a box that is sure to hold the character
  fold(it) {
    const n = this.model.nodes[it.node], own = this.byNode(n), J = it.bones = this.jointsOf(it).map(m => m || M.id()); it.base = own ? this.world[it.node] : M.id(); it.skin = n.skin; this.turnOver(it, own && M.det3(this.world[it.node]) < 0); it.turn = [1, 0, 0, 0, 1, 0, 0, 0, 1]; const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
    for (const [k, b] of this.holds(it.prim)) { const m = J[k] || it.base; for (let r = 0; r < 3; r++) { let c = m[12 + r], e = 0; for (let j = 0; j < 3; j++) { c += m[j * 4 + r] * (b[j] + b[3 + j]) / 2; e += Math.abs(m[j * 4 + r]) * (b[3 + j] - b[j]) / 2; } if (c - e < lo[r]) lo[r] = c - e; if (c + e > hi[r]) hi[r] = c + e; } } it.lo = lo; it.hi = hi; it.late = true; (this.waiting ||= new Set).add(it);
  },
  // the box round the corners each joint has a hold on. A corner is never outside all the boxes of its joints
  holds(p) {
    if (p.held && p.held.rev === p.rev) return p.held.boxes; const boxes = new Map, add = (k, i) => { let b = boxes.get(k); if (!b) boxes.set(k, b = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]); for (let r = 0; r < 3; r++) { const v = p.pos[i * 3 + r]; if (v < b[r]) b[r] = v; if (v > b[3 + r]) b[3 + r] = v; } }; for (let i = 0; i < p.pos.length / 3; i++) { let any = false; for (let q = 0; q < 4; q++) if (p.weights[i * 4 + q] > 0) { any = true; add(p.joints[i * 4 + q], i); } if (!any) add(-1, i); } p.held = { rev: p.rev, boxes }; return boxes;
  },
  // the page's own copy of bent corners, for whatever needs it here. The box is left as it was, so the lamps do not jump
  freshen(only) { for (const it of only ? [only] : this.items) if (it.late) { const { lo, hi } = it, waits = this.waiting.has(it); this.place(it, this.world, null); it.lo = lo; it.hi = hi; if (waits) this.waiting.add(it); } },
  dropSkin(i) { const S = this.model.skins, N = this.model.nodes, was = S[i].joints; S[i] = { gone: true, joints: [], inverse: null }; for (const j of was) if (j >= 0 && N[j] && N[j].gone === 'joint' && !S.some(s => s.joints.includes(j))) N[j].gone = true; }
});
