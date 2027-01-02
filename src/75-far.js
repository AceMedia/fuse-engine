// ---- copies that are far away, drawn with fewer triangles. A mesh of a batch (75-copies) may have one or two simpler versions: worked out here with simplify() (42), or given.
// Each copy wears the simplest one that is less than a dot and a half from the truth, or the one its distance asks for. The list of places stays as it is: inside each cell of 64 the near ones are put first,
// then the next, so a level is a run of the list. A cell that lies wholly in one level costs one comparison, and only cells whose order changes are sent to the card again.
// Only the live view does this. Finished pictures, Rendered, picking and everything measured go by the mesh itself.
const FAR = { pixels: 1.5, least: 200, total: 0, tint: false }, FAR_WORTH = 20000, FAR_GOALS = [.3, .08], SLACK = .08; // triangles a batch must have to be worth it, how much of a mesh each version keeps, and how far past the line a copy goes before it changes
const FAR_TINTS = [[1.6, 4, .3], [4.5, .5, 4]];
const farSeen = new Map; let farHeld = 0; // simpler meshes by what they were made from, as a scene that is opened again has the same ones
function farKey(p) { let h = p.idx.length; for (const a of [p.pos, p.nrm, p.uv, p.uv1, p.col, p.idx]) { if (!a) { h = Math.imul(h ^ 7, 0x5bd1e995); continue; } const w = new Uint32Array(a.buffer, a.byteOffset, a.length); for (let i = 0; i < w.length; i++) { h = Math.imul(h ^ w[i], 0x01000193); h ^= h >>> 15; } } return `${h >>> 0} ${p.pos.length} ${p.idx.length} ${boxOf(p).lo.concat(boxOf(p).hi)}`; }
let farWorker = null; const farJobs = new Map; let farId = 0;
function simplifyAway(p) { // in a worker where the page allows it, otherwise here
  const d = { pos: p.pos, nrm: p.nrm, uv: p.uv, uv1: p.uv1, col: p.col, idx: p.idx }, T = p.idx.length / 3, goals = FAR_GOALS.map(k => Math.max(8, Math.round(T * k))), here = () => simplify(d, goals);
  if (typeof Worker === 'undefined' || T < 400) return Promise.resolve().then(here);
  try { if (!farWorker && farWorker !== 0) { const u = URL.createObjectURL(new Blob([`${simplify.toString()};onmessage=e=>{const q=e.data;try{const r=simplify(q.d,q.goals);postMessage({id:q.id,r},[...new Set(r.flatMap(m=>[m.pos,m.nrm,m.uv,m.uv1,m.col,m.idx]).filter(Boolean).map(a=>a.buffer))])}catch(x){postMessage({id:q.id,bad:String(x)})}}`], { type: 'text/javascript' })); farWorker = new Worker(u); URL.revokeObjectURL(u); farWorker.onmessage = e => { const j = farJobs.get(e.data.id); farJobs.delete(e.data.id); if (j) e.data.r ? j.ok(e.data.r) : j.no(e.data.bad); }; farWorker.onerror = () => { farWorker = 0; for (const j of farJobs.values()) j.no('worker'); farJobs.clear(); }; } } catch { farWorker = 0; }
  if (!farWorker) return Promise.resolve().then(here); return new Promise((ok, no) => { const id = ++farId; farJobs.set(id, { ok, no }); farWorker.postMessage({ id, d, goals }); }).catch(here);
}
// null: by itself, false: never, or { distances, meshes }
function farFrom(d, flat) {
  if (d == null || d === true) return null; if (d === false) return false; if (typeof d !== 'object') throw unsure('Say how a mesh looks from far away with false, or { distances, meshes }.'); const o = {};
  if (d.distances != null) { const l = o.distances = Array.from(d.distances, Number); if (!l.length || l.length > 2 || l.some((v, i) => !(v > 0 && isFinite(v)) || i && v <= l[i - 1])) throw unsure('distances are one or two numbers above 0, the nearer first.'); }
  if (d.meshes != null) { const l = o.meshes = Array.from(d.meshes, m => flat ? findIn(flat.model.meshes, m, 'mesh') : m); if (!l.length || l.length > 2) throw unsure('meshes are one or two simpler meshes, the finer first.'); if (!o.distances || o.distances.length !== l.length) throw unsure('Simpler meshes of your own need a distance for each.'); }
  return o.distances ? o : null;
}

Object.assign(Batch.prototype, {
  // Which version every copy wears. eye: where from, null for a view with no perspective; limits: how far off each begins; own: whether they are for a copy of its own size
  // Returns the stretches of the list to send again
  sort(eye, limits, own) {
    const { n, box: B, cellBox: C, at, off } = this, L = limits.length, key = `${eye} ${limits} ${own}`, fresh = !this.lv, out = []; if (fresh) { this.lv = new Uint8Array(n); this.cut = new Uint8Array(this.cells * 2); for (let c = 0; c < this.cells; c++) this.cut.fill(Math.min(CELL, n - c * CELL), c * 2, c * 2 + 2); this.sizes = new Float32Array(n); this.span = new Float32Array(this.cells * 2); this.level = new Uint8Array(this.cells); this.unread = new Uint8Array(this.cells).fill(1); this.spare = new Uint32Array(CELL * EACH_COPY); this.spareAt = new Uint32Array(CELL); }
    if (key === this.sorted && !this.news) return out; this.sorted = key; this.news = false; const near = limits.map(v => v * (1 - SLACK)), far = limits.map(v => v * (1 + SLACK)), lv = this.lv, W = this.W, [ex, ey, ez] = eye || [0, 0, 0];
    for (let c = 0; c < this.cells; c++) {
      const from = c * CELL, to = Math.min(n, from + CELL), o = c * 6; if (this.unread[c]) { this.unread[c] = 0; let a = Infinity, b = 0; for (let s = from; s < to; s++) { const i = at[s], w = i * 12; let k = 0; for (let j = 0; j < 3; j++) k = Math.max(k, W[w + j] * W[w + j] + W[w + 4 + j] * W[w + 4 + j] + W[w + 8 + j] * W[w + 8 + j]); k = this.sizes[i] = Math.sqrt(k) || 1e-9; if (off[i]) continue; if (k < a) a = k; if (k > b) b = k; } this.span[c * 2] = a; this.span[c * 2 + 1] = b; }
      if (!(C[o] <= C[o + 3])) continue; let lo = 1, hi = 1; if (eye) { let p = 0, q = 0; for (let k = 0; k < 3; k++) { const e = k ? k > 1 ? ez : ey : ex, a = C[o + k] - e, b = e - C[o + 3 + k], d = a > b ? a : b; if (d > 0) p += d * d; const g = Math.abs(a) > Math.abs(b) ? a : b; q += g * g; } lo = Math.sqrt(p); hi = Math.sqrt(q); } if (own) { lo /= this.span[c * 2 + 1]; hi /= this.span[c * 2]; }
      let a = 0, b = 0; while (a < L && lo > far[a]) a++; while (b < L && hi > near[b]) b++; const x = c * 2, N = to - from; if (a === b) { if (this.level[c] !== a) { this.level[c] = a; for (let s = from; s < to; s++) lv[at[s]] = a; this.cut[x] = a > 0 ? 0 : N; this.cut[x + 1] = a > 1 ? 0 : N; } continue; }
      let turned = this.level[c] !== 9, last = 0; const count = [0, 0, 0]; for (let s = from; s < to; s++) { const i = at[s], w = i * 6; let d = 1, l = lv[i]; if (eye) { d = 0; for (let k = 0; k < 3; k++) { const e = k ? k > 1 ? ez : ey : ex, p = B[w + k] - e, q = e - B[w + 3 + k], g = p > q ? p : q; if (g > 0) d += g * g; } d = Math.sqrt(d); } if (own) d /= this.sizes[i]; if (l > L) l = L; while (l < L && d > far[l]) l++; while (l > 0 && d < near[l - 1]) l--; lv[i] = l; count[l]++; if (l < last) turned = true; last = l; }
      this.level[c] = 9; this.cut[x] = count[0]; this.cut[x + 1] = count[0] + count[1]; if (!turned || count.includes(N)) continue; // in order already
      const put = [0, count[0], count[0] + count[1]], { spare, spareAt, u } = this; spare.set(u.subarray(from * EACH_COPY, to * EACH_COPY)); let moved = false; for (let s = 0; s < N; s++) spareAt[s] = at[from + s]; for (let s = 0; s < N; s++) { const i = spareAt[s], t = put[lv[i]]++; if (t === s) continue; moved = true; const p = (from + t) * EACH_COPY, q = s * EACH_COPY; for (let k = 0; k < EACH_COPY; k++) u[p + k] = spare[q + k]; at[from + t] = i; this.slot[i] = from + t; } if (moved) if (out.length && out[out.length - 1] === from) out[out.length - 1] = to; else out.push(from, to);
    }
    return out;
  },
  // how much bigger than the mesh the biggest copy is
  biggest() { const { W } = this; let k = 0; for (let w = 0; w < W.length; w += 12) for (let j = 0; j < 3; j++) k = Math.max(k, W[w + j] * W[w + j] + W[w + 4 + j] * W[w + 4 + j] + W[w + 8 + j] * W[w + 8 + j]); return this.big = Math.sqrt(k); },
  // what can be seen of each version, as runs of the list
  spans(see) {
    const out = [[], [], []], lo = [0, 0, 0], hi = [0, 0, 0], C = this.cellBox; for (let c = 0; c < this.cells; c++) { const o = c * 6; if (see) { for (let k = 0; k < 3; k++) { lo[k] = C[o + k]; hi[k] = C[o + 3 + k]; } if (!(lo[0] <= hi[0]) || !see(lo, hi)) continue; } const at = c * CELL, n = Math.min(CELL, this.n - at), a = this.cut[c * 2], b = this.cut[c * 2 + 1]; if (a) addRun(out[0], at, a); if (b > a) addRun(out[1], at + a, b - a); if (n > b) addRun(out[2], at + b, n - b); } return out;
  },
  spansOf(it) { const out = [[], [], []]; for (const s of Array.from(this.slot.subarray(it.at, it.at + it.times)).sort((a, b) => a - b)) addRun(out[this.lv[this.at[s]]], s, 1); return out; }
});
const addRun = (r, at, n) => { const e = r.length; if (e && r[e - 2] + r[e - 1] === at) r[e - 1] += n; else r.push(at, n); };

Object.assign(Engine.prototype, {
  // true: simpler shapes for far copies of every mesh that is worth it. false: for none. null, as it is to begin with: only for meshes that were given some. { pixels, least, total, tint }: true, and how
  setFarShapes(on) {
    let o = on == null ? null : !!on; if (on && typeof on === 'object') { o = { ...FAR, ...on }; if (!(o.pixels > 0 && isFinite(o.pixels))) throw unsure('pixels is how many dots of the screen a far shape may be out by, above 0.'); if (!(o.least >= 0)) throw unsure('least is a number of triangles.'); if (!(o.total >= 0)) throw unsure('total is a number of triangles, over all the copies.'); } else if (o) o = { ...FAR }; this.farSet = o; this.shadowKey = null; if (this.flat) for (const b of this.flat.batches) b.sorted = ''; this.touch();
  },
  // the same for one mesh. null: as setFarShapes() says, false: never, { distances }: how far off, in the units of the scene, each simpler version begins, { distances, meshes }: with meshes of your own
  setMeshFar(target, how) { const flat = this.opened(), i = findIn(flat.model.meshes, target, 'mesh'), o = farFrom(how, flat); this.edit(() => { flat.model.meshes[i].far = o; this.shadowKey = null; this.touch(); }); },
  // what there is just now: { on, meshes: [{ name, triangles: [as made, simpler, simplest], out: how far each is from the mesh }], waiting, ms: the time it took, bytes }
  farShapes() { const out = { on: !!this.farSet, meshes: [], waiting: (this.farLine || []).length + (this.farBusy ? 1 : 0), ms: this.farMs || 0, bytes: 0 }; if (this.flat) for (const b of this.flat.batches) { const F = b.far; if (!F) continue; out.meshes.push({ name: this.flat.model.meshes[this.flat.model.nodes[b.items[0].node].mesh].name, copies: b.n, triangles: [b.prim, ...F.prims].map(p => p.idx.length / 3), out: F.errors.slice() }); for (const p of F.prims) out.bytes += p.pos.length / 3 * STRIDE * 4 + p.idx.byteLength; } return out; },
  // the triangles in all the copies of the meshes that have enough of them
  farHeavy() { let n = 0; for (const b of this.flat.batches) { const T = b.prim.idx.length / 3; if (!b.clear && T >= this.farSet.least) n += T * b.n; } return n; },
  // what this batch asks for, or null
  farWanted(b) { const set = this.farSet, m = this.flat.model.meshes[this.flat.model.nodes[b.items[0].node].mesh], how = m && m.far; if (set === false || how === false || !how && !set || b.clear) return null; const T = b.prim.idx.length / 3; return how || (T >= set.least && T * b.n >= FAR_WORTH && (!set.total || this.farHeavy() >= set.total) ? 'auto' : null); },
  // give every batch the simpler shapes that are ready, and begin on those that are not
  farReady() {
    const { flat } = this, meshes = flat.model.meshes; for (const b of flat.batches) {
      const how = b.rigid ? false : this.farWanted(b), p = b.prim; if (!how) { b.far = null; continue; } let r = p.far; if (!r || r.pos !== p.pos || r.rev !== p.rev || r.how !== (how.meshes ? how : 'auto')) {
        r = p.far = { pos: p.pos, rev: p.rev, how: how.meshes ? how : 'auto', F: null, at: performance.now() }; if (how.meshes) { const k = meshes[flat.model.nodes[b.items[0].node].mesh].prims.indexOf(p), own = how.meshes.map(i => { const q = meshes[i] && meshes[i].prims[k]; if (q && !q.nrm) Object.assign(q, { ...facet(q), from: q.idx, given: q.pos.length / 3 }); return q; }).filter(Boolean); if (own.length === how.meshes.length) r.F = { prims: own.map(q => ({ ...q, targets: [], tan: p.tan && q.uv ? tangentsFor(q) : null })), errors: own.map(() => null) }; }
        else { r.key = farKey(p); const was = farSeen.get(r.key); if (was) { farSeen.delete(r.key); farSeen.set(r.key, was); this.farDone(p, r, was); } else (this.farLine ||= []).push({ flat, p, r }); } } b.far = r.F; }
    this.farNext();
  },
  farDone(p, r, list) { const size = V.len(V.sub(boxOf(p).hi, boxOf(p).lo)), F = { prims: [], errors: [] }; let last = p.idx.length; for (const q of list) if (q.idx.length && q.idx.length < last * .75 && q.error < size * .4) { last = q.idx.length; F.prims.push({ ...q, targets: [], tan: p.tan && q.uv ? tangentsFor(q) : null }); F.errors.push(Math.max(q.error, size * 1e-4)); } r.F = F.prims.length ? F : null; },
  // one at a time, and not in the middle of an edit
  farNext() {
    const line = this.farLine; if (this.farBusy || !line || !line.length || this.dead) return; const { flat, p, r } = line.shift(), old = () => this.dead || flat !== this.flat || p.far !== r || p.rev !== r.rev || p.pos !== r.pos; if (old()) return this.farNext(); this.farBusy = true; let t = 0; const end = () => { this.farBusy = false; if (this.dead) return; if (line.length) this.farNext(); if (!this.farBusy) { this.shadowKey = null; this.touch(); } };
    (p.rev ? new Promise(k => setTimeout(k, 400)) : Promise.resolve()).then(() => old() ? null : (t = performance.now(), simplifyAway(p))).then(list => { if (!list) return; this.farMs = (this.farMs || 0) + performance.now() - t; const size = q => (q.pos.length * 4 + q.idx.length) * 4; farSeen.set(r.key, list); for (const q of list) farHeld += size(q); for (const [k, l] of farSeen) { if (farHeld < 6.4e7) break; for (const q of l) farHeld -= size(q); farSeen.delete(k); } if (!old()) this.farDone(p, r, list); }).catch(e => console.warn('A far shape could not be made, so the mesh is drawn whole.', e)).then(end);
  },
  copiesFor(cam, rows) { const many = this.readyCopies(); if (this.simple) this.sortFar(many, cam, rows); return many; },
  // for one view: cam as view() gives it, rows: how many dots it is high
  sortFar(cards, cam, rows) {
    const set = this.farSet || FAR, { gl } = this, sharp = this.panels && this.farFine ? this.farFine : rows / (2 * cam.hh); for (const c of cards) { const b = c.b, F = b.far; if (!F || !c.far) continue; const how = this.flat.model.meshes[this.flat.model.nodes[b.items[0].node].mesh].far, own = !(how && how.distances), k = sharp / set.pixels, limits = own ? F.errors.map(e => e * k) : how.distances.slice(0, F.prims.length); if (limits[1] < limits[0]) limits[1] = limits[0];
      const due = b.sort(own && cam.flat ? null : cam.eye, limits, own); if (due.length) gl.bindBuffer(gl.ARRAY_BUFFER, c.list); for (let i = 0; i < due.length; i += 2) gl.bufferSubData(gl.ARRAY_BUFFER, due[i] * EACH_COPY * 4, b.u, due[i] * EACH_COPY, (due[i + 1] - due[i]) * EACH_COPY); }
  },
  // Several displays (89) show one world, so a copy that lies over two of them has to be the same in both: all go by the one with the finest dots, at full size
  farPanels(list) { this.farFine = this.farSet === false ? 0 : Math.max(0, ...list.filter(p => p.see).map(p => { const c = p.own.canvas; return c.height / (2 * this.view(p.own.camera, c.width, c.height, null).hh); })); },
  // the simpler shapes of a batch on the card: the same list of places, with other corners
  farCards(c) {
    const { g, m } = this, F = c.b.far; if (c.farOf === F) return; if (c.far) { const gone = c.far.flatMap(q => [q.vao, q.lineVao]).filter(Boolean); g.free(gone); c.held = c.held.filter(h => !gone.includes(h)); m.cardsOf = null; } c.farOf = F; c.far = F && F.prims.map(p => { p.material = c.b.prim.material; const shape = this.shapeOf(p), q = { b: c.b, shape, list: c.list, vao: this.copyLayout(shape.vbo, shape.ibo, c.list, shape.fold), lineVao: null, first: 0, lineFirst: 0, prim: p }; c.held.push(q.vao); return q; }); c.b.sorted = '';
  },
  // The furthest copies may be drawn from inside the surface that made the shadow, so theirs is looked up a little further out
  farBias(q, c, j) { const e = j && (c.b.far.errors[j - 1] ?? V.len(V.sub(boxOf(c.b.prim).hi, boxOf(c.b.prim).lo)) * .02); if (!q || !q.u.uSlot) return; const s = this.SL.slice(); if (e) for (let i = 2; i < 16; i += 4) s[i] += e * (c.b.big || c.b.biggest()) / 1.5; this.g.set(q, { uSlot: s }); },
  // the version that a shadow map with dots this wide cannot tell from the mesh
  farShade(c, dot) { const F = this.simple && c.far && c.b.far; let j = 0; const big = F ? c.b.biggest() : 1; if (F) for (let k = 0; k < F.errors.length; k++) if (F.errors[k] && F.errors[k] * big < dot * .75) j = k + 1; return j; },
  farTint(w, j) { const { gl } = this, on = this.simple && this.farSet && this.farSet.tint; if (on) { w.tinted = true; gl.disableVertexAttribArray(11); gl.vertexAttrib4f(11, ...(j ? FAR_TINTS[j - 1] : [1, 1, 1]), 1); } else if (w.tinted) { w.tinted = false; gl.enableVertexAttribArray(11); } }
});
