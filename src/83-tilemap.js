// ---- maps made of square tiles, for any kind of game seen from the side or from above. A map is only numbers, so it needs no page: the engine draws it (scene2d.set(id, { map, sheet })) and the physics can stand on it (85).
// A cell holds 0 for nothing, or a tile's number, which is its frame in the sheet and one more. The top bits turn it over, as in Tiled. Row 0 is the top one, and the map stands on its place with its bottom left corner.
const TILE_X = 0x80000000, TILE_Y = 0x40000000, TILE_D = 0x20000000, TILE_ID = 0x1fffffff, WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]; // up, right, down, left, then the corners from top right
class Tilemap {
  constructor({ width, height, tile = 1, layers = [{ name: 'main' }], tiles = {}, rules = {}, chunk = 32 } = {}) {
    if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width * height <= 16e6)) throw unsure('A map needs a width and a height in tiles, up to sixteen million tiles.'); if (!(Number.isInteger(chunk) && chunk >= 4 && chunk <= 256)) throw unsure('chunk is a whole number from 4 to 256.');
    this.width = width; this.height = height; this.tile = pair(tile, 'tile'); this.chunk = chunk; this.across = Math.ceil(width / chunk); this.down = Math.ceil(height / chunk); this.watchers = new Set; this.layers = []; this.tiles = {}; this.rules = {}; this.moving = false; this.foot = 0; this.version = 0; for (const k in tiles) this.setTile(+k, tiles[k]); for (const k in rules) this.setRule(k, rules[k]); for (const l of layers) this.addLayer(l);
  }
  watch(w) { this.watchers.add(w); }
  changed(list) { this.version++; for (const w of this.watchers) { if (list) w.list = null; w.touch(); } }
  // data: the cells, a row at a time from the top. collide: false when it is only for show
  addLayer({ name, data, order = this.layers.length, layer = null, visible = true, collide = true, opacity = 1 } = {}) { const n = this.width * this.height, D = new Uint32Array(n); if (data) { if (data.length !== n) throw unsure(`The layer ${name} must hold ${n} tiles, not ${data.length}.`); D.set(data); } this.layers.push({ name: name != null ? String(name) : `Layer ${this.layers.length + 1}`, data: D, land: null, order, layer, visible: !!visible, collide: !!collide, opacity: share01(opacity, 'opacity'), marks: new Uint32Array(this.across * this.down).fill(1) }); this.changed(true); return this.layers.length - 1; }
  setLayer(ref, d) { const l = this.at(ref); for (const k of ['name', 'order', 'layer', 'visible', 'collide']) if (d[k] !== undefined) l[k] = d[k]; if (d.opacity !== undefined) l.opacity = share01(d.opacity, 'opacity'); this.changed(d.layer !== undefined); return this; }
  at(ref = 0) { const l = typeof ref === 'number' ? this.layers[ref] : this.layers.find(x => x.name === ref); if (!l) throw unsure(`The map has no layer called ${ref}.`); return l; }
  // What a kind of tile is: { solid, oneWay, shape: [[x, y], ...], trigger, friction, bounce, play, foot }, or null for only a picture. shape is a bulging outline from 0 to 1, y up. play: an animation of the sheet. foot: how many tiles below its own the thing it is part of stands, where rows go in front by height
  setTile(n, d) {
    if (!(Number.isInteger(n) && n > 0 && n <= TILE_ID)) throw unsure('Tiles are numbered from 1.'); if (d == null) delete this.tiles[n]; else { const t = { ...d }; if (t.shape) { numbers(t.shape.flat(), 'shape', 2); if (t.shape.length < 3) throw unsure('shape needs at least three corners.'); t.solid = true; } if (t.oneWay && t.shape) throw unsure('A tile that is solid from above only cannot have a shape.'); if (t.foot != null && !(Number.isInteger(t.foot) && t.foot >= 0 && t.foot <= 64)) throw unsure('foot is how many tiles down the thing stands, a whole number from 0.'); this.tiles[n] = t; }
    this.moving = Object.values(this.tiles).some(t => t.play != null); this.foot = Math.max(0, ...Object.values(this.tiles).map(t => t.foot || 0)); for (const l of this.layers) l.marks.forEach((_, i) => l.marks[i]++); this.changed(); return this;
  }
  get(x, y, layer = 0) { return x >= 0 && y >= 0 && x < this.width && y < this.height ? this.at(layer).data[y * this.width + x] : 0; }
  put(l, x, y, n) { if (!(x >= 0 && y >= 0 && x < this.width && y < this.height)) return false; const i = y * this.width + x; if (l.data[i] === n >>> 0) return false; l.data[i] = n; l.marks[(y / this.chunk | 0) * this.across + (x / this.chunk | 0)]++; return true; }
  set(x, y, n, layer = 0) { const l = this.at(layer); if (l.land && x >= 0 && y >= 0 && x < this.width && y < this.height) l.land[y * this.width + x] = 0; if (this.put(l, x, y, n)) this.changed(); return this; }
  fill(x, y, w, h, n, layer = 0) { const l = this.at(layer); let any = false; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.put(l, i, j, n)) any = true; if (any) this.changed(); return this; }

  // ---- edges that choose themselves. A rule is a list of 16 tiles by which neighbours match (up 1, right 2, down 4, left 8), or a function (sides, x, y, map) where corners count too: top right 16, bottom right 32, bottom left 64, top left 128, each only when both sides by it match.
  // joins: other rules that count as the same. outside: does past the edge of the map count? It does unless you say.
  setRule(name, r) { const d = Array.isArray(r) || typeof r === 'function' ? { tiles: r } : r || {}; if (typeof d.tiles !== 'function' && !(Array.isArray(d.tiles) && d.tiles.length === 16)) throw unsure(`The rule ${name} needs 16 tiles, or a function that picks one.`); const was = this.rules[name]; this.rules[name] = { name, no: was ? was.no : Object.keys(this.rules).length + 1, tiles: d.tiles, joins: d.joins || [], outside: d.outside !== false }; return this; }
  // paint(x, y, 'grass') or paint(x, y, null) to rub out: the tile and its neighbours choose their pictures again
  paint(x, y, name, layer = 0) { return this.paintAll([[x, y]], name, layer); }
  paintAll(cells, name, layer = 0) {
    const l = this.at(layer), rule = name == null ? null : this.rules[name]; if (name != null && !rule) throw unsure(`The map has no rule called ${name}.`); l.land ||= new Uint16Array(this.width * this.height); const due = new Set; let any = false; for (const [x, y] of cells) { if (!(x >= 0 && y >= 0 && x < this.width && y < this.height)) continue; l.land[y * this.width + x] = rule ? rule.no : 0; if (!rule && this.put(l, x, y, 0)) any = true; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (x + i >= 0 && y + j >= 0 && x + i < this.width && y + j < this.height) due.add((y + j) * this.width + x + i); }
    const by = Object.values(this.rules); for (const i of due) { const r = by.find(q => q.no === l.land[i]); if (!r) continue; const cx = i % this.width, cy = i / this.width | 0, m = this.sides(l, cx, cy, r), n = typeof r.tiles === 'function' ? r.tiles(m, cx, cy, this) : r.tiles[m & 15]; if (this.put(l, cx, cy, n || 0)) any = true; } if (any) this.changed(); return this;
  }
  sides(l, x, y, r) { const like = new Set([r.no, ...r.joins.map(k => this.rules[k] && this.rules[k].no)]), is = WAYS.map(([i, j]) => { const a = x + i, b = y + j; return a < 0 || b < 0 || a >= this.width || b >= this.height ? r.outside : like.has(l.land[b * this.width + a]); }); let m = 0; for (let k = 0; k < 4; k++) { if (is[k]) m |= 1 << k; if (is[4 + k] && is[k] && is[(k + 1) % 4]) m |= 16 << k; } return m; }

  // ---- places, in the map's own space: metres from its bottom left corner, y up
  cellAt(x, y) { return [Math.floor(x / this.tile[0]), this.height - 1 - Math.floor(y / this.tile[1])]; }
  middleOf(cx, cy) { return [(cx + .5) * this.tile[0], (this.height - cy - .5) * this.tile[1]]; }
  get size() { return [this.width * this.tile[0], this.height * this.tile[1]]; }

  // ---- what is solid: [{ x, y, w, h, tile, oneWay, trigger, friction, bounce }], as few boxes as will do, by their middles; and slopes as { points, walls } in the same list
  solids(layer) {
    const out = [], [tw, th] = this.tile, W = this.width, H = this.height, all = layer !== undefined ? [this.at(layer)] : this.layers.filter(l => l.collide), kindOf = n => { const t = this.tiles[n & TILE_ID]; return t && (t.solid || t.oneWay || t.trigger != null && t.trigger !== false) ? t : null; };
    for (const l of all) {
      const key = new Array(W * H).fill(null), done = new Uint8Array(W * H), slopes = new Map; l.data.forEach((n, i) => { const t = n && kindOf(n); if (!t) return; if (t.shape) { const k = JSON.stringify([t.trigger, t.friction, t.bounce]); if (!slopes.has(k)) slopes.set(k, { t, list: [] }); slopes.get(k).list.push([i, n]); return; } key[i] = JSON.stringify([!!t.oneWay, t.trigger ?? null, t.friction ?? null, t.bounce ?? null]); });
      for (let i = 0; i < key.length; i++) { if (key[i] === null || done[i]) continue; const x = i % W, y = i / W | 0, t = kindOf(l.data[i]); let w = 1, h = 1; while (x + w < W && key[i + w] === key[i] && !done[i + w]) w++; if (!t.oneWay) for (; y + h < H; h++) { let same = true; for (let k = 0; k < w && same; k++) same = key[i + h * W + k] === key[i] && !done[i + h * W + k]; if (!same) break; } for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) done[i + b * W + a] = 1; out.push({ x: (x + w / 2) * tw, y: (H - y - h / 2) * th, w: w * tw, h: h * th, tile: l.data[i] & TILE_ID, layer: l.name, oneWay: !!t.oneWay, trigger: t.trigger ?? null, friction: t.friction, bounce: t.bounce }); }
      const full = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const t = kindOf(l.data[y * W + x]); return !!t && t.solid && !t.shape && !t.trigger; };
      for (const { t, list } of slopes.values()) { // Outlines of neighbours that meet edge to edge are left out, so nothing catches on the joins
        const edges = new Map, on = (a, b) => Math.abs(a - b) < 1e-6; for (const [i, n] of list) { const x = i % W, y = i / W | 0, pts = turned(this.tiles[n & TILE_ID].shape, n), P = pts.map(([a, b]) => [(x + a) * tw, (H - 1 - y + b) * th]); pts.forEach((a, k) => { const b = pts[(k + 1) % pts.length], p = P[k], q = P[(k + 1) % P.length]; if (on(a[0], b[0]) && (on(a[0], 0) && full(x - 1, y) || on(a[0], 1) && full(x + 1, y)) || on(a[1], b[1]) && (on(a[1], 0) && full(x, y + 1) || on(a[1], 1) && full(x, y - 1))) return; const name = (u, v) => `${u.map(z => Math.round(z * 1e4))} ${v.map(z => Math.round(z * 1e4))}`; if (edges.has(name(q, p))) edges.delete(name(q, p)); else edges.set(name(p, q), [p, q]); }); }
        out.push({ walls: [...edges.values()], tile: list[0][1] & TILE_ID, layer: l.name, oneWay: false, trigger: null, friction: t.friction, bounce: t.bounce }); }
    } return out;
  }
  // which frame each moving tile shows at a time, as one word, to know when a chunk must be made again
  framesAt(sheetFor, t) { let s = ''; for (const k in this.tiles) { const a = this.tiles[k].play, sheet = a != null && sheetFor(+k); if (sheet && sheet.anims.has(a)) s += k + ':' + frameNow(sheet.anims.get(a), t) + ' '; } return s; }
  toJSON() { const rules = {}; for (const r of Object.values(this.rules)) if (typeof r.tiles !== 'function') rules[r.name] = { tiles: r.tiles, joins: r.joins, outside: r.outside }; return { width: this.width, height: this.height, tile: this.tile, chunk: this.chunk, tiles: this.tiles, rules, layers: this.layers.map(l => ({ name: l.name, data: [...l.data], order: l.order, layer: l.layer, visible: l.visible, collide: l.collide, opacity: l.opacity })) }; }
}
// a tile's outline the way the tile is turned, going round the same way as before
function turned(shape, n) { let p = shape.map(([x, y]) => { if (n & TILE_D) [x, y] = [1 - y, 1 - x]; if (n & TILE_X) x = 1 - x; if (n & TILE_Y) y = 1 - y; return [x, y]; }), area = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; area += a[0] * b[1] - b[0] * a[1]; }); return area < 0 ? p.reverse() : p; }
FuseEngine.tilemap = opt => new Tilemap(opt);
FuseEngine.tileFlips = { x: TILE_X, y: TILE_Y, turn: TILE_D };

Object.assign(Engine.prototype, {
  // where a map stands: its corner, and one metre each way
  stand2dMap(cam, it, L) { const B = this.under2d(it), p = this.spot2d(cam, it, L); if (!p) return null; const R = M.trs([0, 0, 0], it.turn || [0, 0, Math.sin(it.angle / 2), Math.cos(it.angle / 2)], [it.scale[0], it.scale[1], 1]), m = B ? M.mul(B, R) : R, g = this.grid2d(cam, L); m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; if (g && !m[1] && !m[4]) { m[12] = Math.round(p[0] * g) / g; m[13] = Math.round(p[1] * g) / g; } return m; },
  // the chunks of one layer of a map that can be seen, each a draw of its own that the card already has, or one for each sheet it uses
  runs2d(cam, VP, e, runs) {
    const { it, L, tiles: T, i: no } = e, { map } = it, m = this.stand2dMap(cam, it, L); if (!m) return; const P = M.mul(VP, m), C = map.chunk, [tw, th] = map.tile, { g } = this; if (!it.card || it.card.g !== g) it.card = { g, held: [], chunks: new Map }; if (map.moving) it.frames = map.framesAt(n => this.scene2d.sheetFor(it, n), it.at); const k = it.opacity * T.opacity * L.opacity, tint = k === 1 && it.rgba === 0xffffffff && !L.tint ? null : inkParts([0, 1, 2, 3].map(j => it.colour[j] * L.colour[j]), k);
    for (let y = 0; y < map.down; y++) for (let x = 0; x < map.across; x++) {
      const x0 = x * C * tw - it.over, x1 = Math.min(map.width, (x + 1) * C) * tw + it.over, y1 = (map.height - y * C) * th + it.over, y0 = (map.height - Math.min(map.height, (y + 1) * C)) * th, out = [0, 0, 0, 0]; for (const [a, b] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { const X = P[0] * a + P[4] * b + P[12], Y = P[1] * a + P[5] * b + P[13], W = P[3] * a + P[7] * b + P[15]; if (X > W) out[0]++; if (X < -W) out[1]++; if (Y > W) out[2]++; if (Y < -W) out[3]++; } if (out.includes(4)) continue;
      const at = y * map.across + x, key = no + ' ' + at; let c = it.card.chunks.get(key); if (!c || c.mark !== T.marks[at] || c.of !== T || c.moving && c.frames !== it.frames) c = this.chunk2d(it, T, x, y, c, key, T.marks[at]); for (const p of c.parts) runs.push({ s: this.scene2d.sheets.get(p.id), lit: it.lit ?? L.lit, tint, depth: e.depth, dim: it.dim, from: p.from, n: p.n, A: c, m });
    }
  },
  chunk2d(it, T, x, y, was, key, mark) {
    const { map, card } = it, C = map.chunk, W = map.width, c = was || this.array2d(), q = { ...this.squares2d(), n: 0, f: new Float32Array(EACH2 * C * C), u: null }, S = this.scene2d, many = it.sets.length > 1; c.moving = false; c.parts = [];
    for (const set of it.sets) { const from = q.n, sheet = S.sheets.get(set.id), [tw, th] = map.tile, plain = !many && !set.own, { data } = T, { tiles, height } = map, { frames } = sheet, { first } = set, down = Math.min(height, (y + 1) * C), across = Math.min(W, (x + 1) * C); for (let j = y * C; j < down; j++) for (let i = x * C; i < across; i++) { const v = data[j * W + i]; if (!v || many && S.setFor(it, v & TILE_ID) !== set) continue; const t = tiles[v & TILE_ID]; if (t && t.play != null) c.moving = true; else if (plain && v <= TILE_ID) { const f = frames[v - first]; if (f) q.put(i * tw, (height - 1 - j) * th, 0, tw, 0, 0, 0, th, 0, f.x, f.y, f.x + f.w, f.y + f.h, 0xffffffff); continue; } /* most tiles are as simple as this */ const Q = tileQuad(it, sheet, set, v, i, j); if (Q) q.put(Q[0], Q[1], 0, Q[2], Q[3], 0, Q[4], Q[5], 0, Q[6], Q[7], Q[8], Q[9], 0xffffffff); } if (q.n > from) c.parts.push({ id: set.id, from, n: q.n - from }); }
    c.mark = mark; c.of = T; c.frames = it.frames; this.fill2d(c, q); card.chunks.set(key, c); card.held = [...card.chunks.values()].flatMap(k => [k.vao, k.b]); return c;
  },
  // One row of a layer where lower things go in front: the tiles that stand on it, and those further up that say they belong to what does. They go in with the sprites, so rows with nobody between them are one draw.
  row2d(cam, VP, e, q, join) {
    const { it, L, tiles: T, row } = e, { map } = it, S = this.scene2d; let A = this.rowsAt; if (!A || A.VP !== VP || A.T !== T || A.it !== it) { const m = this.stand2dMap(cam, it, L), P = m && M.mul(VP, m), still = v => Math.abs(v) < 1e-9; A = this.rowsAt = { VP, T, it, m, P, square: m && [1, 3, 4, 7].every(i => still(P[i])), ink: T.opacity === 1 ? it.rgba : inkBytes(it.colour, it.opacity * T.opacity) }; if (map.moving) it.frames = map.framesAt(n => S.sheetFor(it, n), it.at); }
    const { m, P } = A, [tw, th] = map.tile, W = map.width; if (!m) return; for (let f = Math.min(row, map.foot); f >= 0; f--) {
      const j = row - f; let a = 0, b = W - 1; if (A.square) { const y0 = (map.height - 1 - j) * th, u = (P[5] * y0 + P[13]) / P[15], v = (P[5] * (y0 + th + it.over) + P[13]) / P[15]; if (Math.max(u, v) < -1 || Math.min(u, v) > 1) continue; const l = (-P[15] - P[12]) / P[0], r = (P[15] - P[12]) / P[0]; a = Math.max(a, Math.floor((Math.min(l, r) - it.over) / tw)); b = Math.min(b, Math.floor(Math.max(l, r) / tw)); }
      for (let i = a; i <= b; i++) { const v = T.data[j * W + i]; if (!v || footOf(map, v) !== f) continue; const set = S.setFor(it, v & TILE_ID), s = set && S.sheets.get(set.id), Q = set && tileQuad(it, s, set, v, i, j); if (!Q) continue; const n = q.n; q.put(m[0] * Q[0] + m[4] * Q[1] + m[12], m[1] * Q[0] + m[5] * Q[1] + m[13], m[2] * Q[0] + m[6] * Q[1] + m[14], m[0] * Q[2] + m[4] * Q[3], m[1] * Q[2] + m[5] * Q[3], m[2] * Q[2] + m[6] * Q[3], m[0] * Q[4] + m[4] * Q[5], m[1] * Q[4] + m[5] * Q[5], m[2] * Q[4] + m[6] * Q[5], Q[6], Q[7], Q[8], Q[9], A.ink); join(it, L, e.depth, s, null, n); }
    }
  }
});
const footOf = (map, v) => { const t = map.tiles[v & TILE_ID]; return t && t.foot || 0; };
// ---- which sheets a map takes its tiles from: [{ sheet, first, own }]. first: the tile's number that is its frame 0. own: tiles keep their own size and stand on their square, where they would be made to fit it
const uses = (it, id) => it.sets ? it.sets.some(q => q.id === id) : it.sheet === id, setPart = q => q && typeof q === 'object' && 'sheet' in q ? q : { sheet: q };
function setsFor(it, S, list) {
  let at = 1; if (list != null || !it.sets) it.sets = (Array.isArray(list) ? list : [list ?? it.sheet]).map(q => { const { sheet, first = at, own = false } = setPart(q), s = S.sheetOf(sheet); if (!(Number.isInteger(first) && first >= at)) throw unsure(`The tiles of ${sheet} would begin at ${first}, and those before it go up to ${at - 1}.`); if (s.frames.some(f => f.turned)) throw unsure('A map cannot use a sheet with frames that lie on their side: pack it without turning.'); at = first + s.frames.length; return { id: sheet, first, own: !!own }; });
  it.over = 0; for (const q of it.sets) if (q.own) { const s = S.sheetOf(q.id); for (const f of s.frames) it.over = Math.max(it.over, Math.max(f.w, f.h) / s.ppu - Math.min(...it.map.tile)); }
}
Object.assign(Scene2D.prototype, {
  setFor(it, no) { for (let i = it.sets.length - 1; i >= 0; i--) if (it.sets[i].first <= no) return it.sets[i]; return null; },
  sheetFor(it, no) { const q = this.setFor(it, no); return q && this.sheets.get(q.id); }
});
// One tile as [corner x, y, one side x, y, the other side x, y, its part of the picture], in the map's own space, or null when there is no such frame. The same list is used again.
const TQ = new Float64Array(10);
function tileQuad(it, s, set, v, i, j) {
  const { map } = it, [tw, th] = map.tile, id = v & TILE_ID, t = map.tiles[id], f = s.frames[t && t.play != null && s.anims.has(t.play) ? frameNow(s.anims.get(t.play), it.at) : id - set.first]; if (!f) return null; const X = i * tw, Y = (map.height - 1 - j) * th, H = v & TILE_X, U = v & TILE_Y, D = v & TILE_D, w = set.own ? (D ? f.h : f.w) / s.ppu : tw, h = set.own ? (D ? f.w : f.h) / s.ppu : th, x1 = f.x + f.w, y1 = f.y + f.h;
  if (D) { TQ[0] = H ? X : X + w; TQ[1] = U ? Y : Y + h; TQ[2] = 0; TQ[3] = U ? h : -h; TQ[4] = H ? w : -w; TQ[5] = 0; TQ[6] = f.x; TQ[7] = f.y; TQ[8] = x1; TQ[9] = y1; } else { TQ[0] = X; TQ[1] = Y; TQ[2] = w; TQ[3] = 0; TQ[4] = 0; TQ[5] = h; TQ[6] = H ? x1 : f.x; TQ[7] = U ? y1 : f.y; TQ[8] = H ? f.x : x1; TQ[9] = U ? f.y : y1; } return TQ;
}
