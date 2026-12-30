// ---- several displays: where each one stands in the room, and one world seen through all of them.
// The room is in metres: x to the right, y up, z towards the person. A display is a flat pane: its middle, yaw (turned to the right), pitch (leant back)
// and roll (clockwise as looked at) in degrees, and the real width and height of what lights up. The eye is a point in the same room.
const DISPLAYS = 'fuse-displays', MOST_DISPLAYS = 16, FAR_OFF = 50, PANE = [.05, 20], TURN = Math.PI / 180;
const plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const inTurn = v => { const t = ((v + 180) % 360 + 360) % 360 - 180; return t === -180 && v > 0 ? 180 : t; };
function amount(v, what, lo, hi, or) { if (v == null && or !== undefined) return or; if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw unsure(`${what} must be a number from ${lo} to ${hi}.`); return v; }
const place3 = (v, what, or) => { if (v == null && or) return [...or]; if (!Array.isArray(v) || v.length !== 3) throw unsure(`${what} must be three numbers, in metres.`); return v.map(x => amount(x, what, -FAR_OFF, FAR_OFF)); };
const wordOr = (v, what, or) => { if (v == null) return or; if (typeof v !== 'string' || v.length > 200) throw unsure(`${what} must be a short piece of text.`); return v; };
// One display, checked. Whatever is wrong is said in words, as a layout may come out of a saved file.
function readDisplay(d) {
  if (!plainObject(d) || typeof d.id !== 'string' || !d.id || d.id.length > 200) throw unsure('Every display needs an id.'); const at = `Display ${d.id}: `, px = d.pixels ?? null;
  if (px && !(Array.isArray(px) && px.length === 2 && px.every(n => Number.isInteger(n) && n > 0 && n <= 65536))) throw unsure(at + 'pixels must be two whole numbers, across and down.');
  return { id: d.id, name: wordOr(d.name, at + 'name', d.id), role: wordOr(d.role, at + 'role', ''), centre: place3(d.centre, at + 'centre', [0, 0, 0]), yaw: inTurn(amount(d.yaw, at + 'yaw', -3600, 3600, 0)), pitch: inTurn(amount(d.pitch, at + 'pitch', -3600, 3600, 0)), roll: inTurn(amount(d.roll, at + 'roll', -3600, 3600, 0)), width: amount(d.width, at + 'width', ...PANE), height: amount(d.height, at + 'height', ...PANE), pixels: px && [...px], refresh: d.refresh == null ? null : amount(d.refresh, at + 'refresh', 1, 1000), measured: d.measured === true };
}
// { game: { display: role } }: what the player chose for each game. A display that is gone, or a role the game no longer has, does no harm
function readChoices(g) { if (g == null) return {}; if (!plainObject(g) || Object.keys(g).length > 500) throw unsure('games must be a list of choices by game.'); const out = {}; for (const [k, c] of Object.entries(g)) { if (!plainObject(c) || k.length > 200 || k === '__proto__') throw unsure('games must be a list of choices by game.'); out[k] = {}; for (const [d, r] of Object.entries(c).slice(0, 64)) if (d.length <= 200 && d !== '__proto__' && typeof r === 'string' && r.length <= 60) out[k][d] = r; } return out; }
function readLayout(source) {
  let l = source; if (typeof l === 'string') try { l = JSON.parse(l); } catch { throw unsure('That is not a display layout: it is not JSON.'); }
  if (!plainObject(l) || !Array.isArray(l.displays)) throw unsure('A display layout has a list called displays.'); if (l.format != null && l.format !== DISPLAYS) throw unsure('That is not a display layout.'); if (l.version != null && l.version !== 1) throw unsure('That display layout was saved by a newer version.');
  if (!l.displays.length || l.displays.length > MOST_DISPLAYS) throw unsure(`A layout has from 1 to ${MOST_DISPLAYS} displays.`); const displays = l.displays.map(readDisplay), ids = new Set(displays.map(d => d.id)); if (ids.size !== displays.length) throw unsure('Two displays have the same id.');
  if (l.main != null && !ids.has(l.main)) throw unsure('main must be the id of one of the displays.'); return { format: DISPLAYS, version: 1, eye: place3(l.eye, 'eye', [0, 0, .6]), main: l.main ?? displays[0].id, displays, games: readChoices(l.games) };
}
// Which way a display's picture runs, and which way it faces: rolled first, then leant back, then turned
function paneOf(d) {
  const cy = Math.cos(d.yaw * TURN), sy = Math.sin(d.yaw * TURN), cp = Math.cos(d.pitch * TURN), sp = Math.sin(d.pitch * TURN), cr = Math.cos(d.roll * TURN), sr = Math.sin(d.roll * TURN);
  const turned = (x, y) => { const X = x * cr + y * sr, Y = y * cr - x * sr; return [X * cy - Y * sp * sy, Y * cp, -X * sy - Y * sp * cy]; };
  return { centre: [...d.centre], right: turned(1, 0), up: turned(0, 1), normal: [cp * sy, sp, cp * cy], width: d.width, height: d.height };
}
const onPane = (p, u, v) => V.add(p.centre, V.add(V.mul(p.right, (u - .5) * p.width), V.mul(p.up, (.5 - v) * p.height)));
// The camera that sees the world through one display (R. Kooima, Generalized Perspective Projection, 2009): it looks square on to the pane, and the pane's edges are the edges of the view.
// null when the eye is not in front of the pane, as nothing can be seen through it then.
//   eye: where the eye is now. seat: the point in the room that `camera` stands for. camera: the pose of that point in the world. scale: world units to a metre.
function throughPane(d, { eye = [0, 0, .6], seat = eye, camera = null, scale = 1, part = null, near = null, far = null } = {}) {
  const p = paneOf(d), k = part || [0, 0, 1, 1], C = onPane(p, k[0] + k[2] / 2, k[1] + k[3] / 2), to = V.sub(C, eye), away = -V.dot(to, p.normal); if (!(away > 1e-3)) return null;
  const hw = p.width * k[2] / 2 / away, hh = p.height * k[3] / 2 / away, ox = V.dot(to, p.right) / away, oy = V.dot(to, p.up) / away, at = V.mul(V.sub(eye, seat), scale); let m = [...p.right, 0, ...p.up, 0, ...p.normal, 0, ...at, 1];
  if (camera) { const c = camera.matrix ? [...camera.matrix] : M.look(camera.position || [0, 0, 5], camera.target || [0, 0, 0], camera.up); for (let i = 0; i < 3; i++) { const l = Math.hypot(c[i * 4], c[i * 4 + 1], c[i * 4 + 2]) || 1; for (let j = 0; j < 3; j++) c[i * 4 + j] /= l; } m = M.mul(c, m); }
  const n = near || .01 * scale, f = Math.max(far || 1000 * scale, n * 1.001); return { matrix: m, projectionMatrix: M.proj(hw, hh, ox, oy, n, f), near: near ?? 0, ...(far ? { far } : {}) }; // near 0: the engine fits near and far to the model by itself
}
// Where a point of the room shows on a display: across and down it, from 0 to 1. null when it is behind the eye.
function onDisplay(d, eye, point) {
  const p = paneOf(d), ray = V.sub(point, eye), go = V.dot(ray, p.normal), reach = V.dot(V.sub(p.centre, eye), p.normal); if (Math.abs(go) < 1e-12 || !(reach / go > 0)) return null;
  const at = V.sub(V.add(eye, V.mul(ray, reach / go)), p.centre); return [V.dot(at, p.right) / p.width + .5, .5 - V.dot(at, p.up) / p.height];
}
// All the displays laid side by side in one canvas at one scale, about where they stand as seen from the front. Those that would overlap (a side one that is turned in) are moved apart.
// The answer is [x, y, width, height] for each id, from 0 to 1 of the canvas and from its top left.
function arrangeFlat(layout, { width = 16, height = 9, gap = .012 } = {}) {
  const main = layout.displays.find(d => d.id === layout.main) || layout.displays[0], rest = layout.displays.filter(d => d !== main).sort((a, b) => V.len(V.sub(a.centre, main.centre)) - V.len(V.sub(b.centre, main.centre))), put = [];
  for (const d of [main, ...rest]) {
    const r = { id: d.id, x: d.centre[0], y: -d.centre[1], w: d.width + gap, h: d.height + gap };
    for (let go = 0; go < 64; go++) { const o = put.find(q => Math.abs(q.x - r.x) < (q.w + r.w) / 2 - 1e-9 && Math.abs(q.y - r.y) < (q.h + r.h) / 2 - 1e-9); if (!o) break; const dx = r.x - o.x, dy = r.y - o.y, X = (o.w + r.w) / 2 - Math.abs(dx), Y = (o.h + r.h) / 2 - Math.abs(dy); if (X <= Y) r.x += (dx < 0 ? -X : X) * 1.000001; else r.y += (dy < 0 ? -Y : Y) * 1.000001; } put.push(r);
  }
  const x0 = Math.min(...put.map(r => r.x - r.w / 2)), x1 = Math.max(...put.map(r => r.x + r.w / 2)), y0 = Math.min(...put.map(r => r.y - r.h / 2)), y1 = Math.max(...put.map(r => r.y + r.h / 2)), k = Math.min(width / (x1 - x0), height / (y1 - y0)), left = (width - (x1 - x0) * k) / 2, top = (height - (y1 - y0) * k) / 2, out = {};
  for (const r of put) { const d = layout.displays.find(q => q.id === r.id); out[r.id] = [(left + (r.x - d.width / 2 - x0) * k) / width, (top + (r.y - d.height / 2 - y0) * k) / height, d.width * k / width, d.height * k / height]; } return out;
}

// A layout that is in use: it can be changed, displays can go and come back, and whoever listens is told.
// A display that has gone keeps its place for when it comes back, and is still in what is saved.
function layoutInUse(source) {
  let layout = readLayout(source); const gone = new Set, ears = new Set, here = () => layout.displays.filter(d => !gone.has(d.id)), known = id => { const d = layout.displays.find(q => q.id === id); if (!d) throw unsure(`There is no display called ${id}.`); return d; };
  let was = null; const tell = (why, ids) => { const list = here(), e = { why, ids, here: list.map(d => d.id), main: L.main, mainGone: why === 'away' && ids.includes(was) }; was = L.main; for (const f of [...ears]) try { f(e); } catch (x) { console.error(x); } };
  const L = {
    get all() { return layout.displays.map(d => ({ ...d, centre: [...d.centre], here: !gone.has(d.id) })); }, get here() { return here().map(d => ({ ...d, centre: [...d.centre] })); }, get eye() { return [...layout.eye]; },
    get main() { const list = here(); return list.some(d => d.id === layout.main) ? layout.main : list.length ? list[0].id : null; }, // the one that takes over when the main display has gone
    get: id => { const d = layout.displays.find(q => q.id === id); return d ? { ...d, centre: [...d.centre], here: !gone.has(id) } : null; },
    set(id, change) { known(id); const next = readLayout({ ...layout, displays: layout.displays.map(d => d.id === id ? { ...d, ...change, id } : d) }); layout = next; tell('moved', [id]); },
    setEye(eye) { layout = { ...layout, eye: place3(eye, 'eye') }; tell('eye', []); }, setMain(id) { known(id); layout = { ...layout, main: id }; tell('main', [id]); },
    add(d) { layout = readLayout({ ...layout, displays: [...layout.displays, d] }); tell('added', [d.id]); }, remove(id) { known(id); const displays = layout.displays.filter(d => d.id !== id); layout = readLayout({ ...layout, displays, main: layout.main === id ? null : layout.main }); gone.delete(id); tell('removed', [id]); },
    away(id) { known(id); if (gone.has(id)) return; gone.add(id); tell('away', [id]); }, back(id) { known(id); if (gone.delete(id)) tell('back', [id]); },
    choice: game => ({ ...(Object.hasOwn(layout.games, String(game)) ? layout.games[game] : {}) }), choose(game, id, role) { known(id); const was = L.choice(game); if (role == null) delete was[id]; else was[id] = String(role); layout = readLayout({ ...layout, games: { ...layout.games, [String(game)]: was } }); tell('role', [id]); }, // role: '' for nothing, null to leave it to the game
    replace(next) { layout = readLayout(next); for (const id of [...gone]) if (!layout.displays.some(d => d.id === id)) gone.delete(id); tell('moved', layout.displays.map(d => d.id)); },
    // the ids that are plugged in now; ids that the layout does not know are given back, for the page to ask about
    present(ids) { const have = new Set(ids), out = [], back = []; for (const d of layout.displays) if (have.has(d.id)) { if (gone.delete(d.id)) back.push(d.id); have.delete(d.id); } else if (!gone.has(d.id)) { gone.add(d.id); out.push(d.id); } if (out.length) tell('away', out); if (back.length) tell('back', back); return [...have]; },
    on(f) { ears.add(f); return () => ears.delete(f); }, toJSON: () => readLayout(layout)
  }; was = L.main; return L;
}

// ---- the live view through several displays
const PANEL_KEEPS = ['canvas', 'camera', 'live', 'layer', 'small', 'big', 'shown', 'overDirty', 'traced'], LESS = [1, .75, .5, .5];
Object.assign(Engine.prototype, {
  // { layout, views, show, scale, steady }, or null for the ordinary single view
  setDisplays(set) {
    const old = this.panels; let P = null; if (set) {
      if (!plainObject(set) || !set.layout) throw unsure('setDisplays() takes a layout.'); const layout = typeof set.layout.toJSON === 'function' && set.layout.on ? set.layout : layoutInUse(set.layout), views = {}, scale = amount(set.scale, 'scale', 1e-6, 1e6, 1); if (set.views && set.show) throw unsure('Give views or show, not both.');
      for (const [id, v0] of Object.entries(set.show ? { [set.show]: {} } : set.views || {})) {
        if (!layout.get(id)) throw unsure(`There is no display called ${id}.`); const v = Array.isArray(v0) ? { box: v0 } : v0 || {}, four = (b, what) => { if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite) || !(b[2] > 0 && b[3] > 0)) throw unsure(`${what} must be [x, y, width, height].`); return [...b]; };
        if (v.to && !v.to.getContext) throw unsure('to must be a canvas.'); views[id] = { box: four(v.box || [0, 0, 1, 1], 'box'), part: v.part ? four(v.part, 'part') : null, to: v.to || null, scale: amount(v.scale, 'scale', .1, 2, 1), rate: v.rate == null ? null : amount(v.rate, 'rate', 1, 1000) };
      }
      P = { layout, views: set.views || set.show ? views : null, scale, eye: null, list: new Map, frames: 0, steady: set.steady !== false, pace: ladder(), blind: [], roles: set.roles ? readRoles(set.roles) : null, game: set.game ?? '', cameras: plainObject(set.cameras) ? set.cameras : {}, always: set.always === true, single: false, cast: null }; P.off = layout.on(e => { P.cast = null; this.touch(); this.emit('displays', e); });
    }
    if (old) { old.off(); for (const p of old.list.values()) this.dropPanel(p); } this.panels = P; this.shown = null; this.key = null; this.touch(); return P && P.layout;
  },
  // Where the eye is now, for head tracking: the displays stay where they are in the world and the view through them shifts. null puts it back to the layout's own.
  setEye(eye) { if (!this.panels) throw unsure('Call setDisplays() first.'); this.panels.eye = eye ? place3(eye, 'eye') : null; this.moved = performance.now(); this.touch(); },
  // the camera that sees through one display now, ready for render()
  displayCamera(id) { const P = this.panels; if (P && P.roles) { const v = this.panelViews().find(q => q.id === id); if (v && v.eyes) return v.eyes(this.camera); if (v && P.single) return { ...this.camera }; } const d = P && P.layout.get(id); if (!d) throw unsure(`There is no display called ${id}.`); const v = P.views && P.views[id], seat = P.layout.eye; return throughPane(d, { eye: P.eye || seat, seat, camera: this.camera, scale: P.scale, part: v && v.part, near: this.camera.near, far: this.camera.far }); },
  // which display is under a point of the canvas (CSS pixels from its top left), and where on that display, from 0 to 1
  displayAt(x, y) { const P = this.panels, c = this.canvas; if (!P) return null; const X = x / (c.clientWidth || c.width || 1), Y = y / (c.clientHeight || c.height || 1); for (const { id, view, flip } of this.panelViews().reverse()) { const b = view.box; if (view.to || flip || X < b[0] || Y < b[1] || X > b[0] + b[2] || Y > b[1] + b[3]) continue; const k = view.part || [0, 0, 1, 1]; return { id, x: k[0] + (X - b[0]) / b[2] * k[2], y: k[1] + (Y - b[1]) / b[3] * k[3] }; } return null; },
  panelViews(all) { const P = this.panels, here = P.layout.here; const boxes = P.views ? null : arrangeFlat({ displays: P.layout.all, main: P.layout.toJSON().main }, { width: this.canvas.width || 1, height: this.canvas.height || 1 }); const list = here.filter(d => !P.views || P.views[d.id]).map(d => ({ id: d.id, d, view: P.views ? P.views[d.id] : { box: boxes[d.id], scale: 1 } })); return P.roles ? this.castViews(list, all) : list; },
  dropPanel(p) { if (p.g !== this.g) return; const o = p.own, L = o.live || {}; this.dropFrame(L.F); this.dropFrame(L.spare); this.dropLayer(o.layer); this.dropLayer(o.small); if (o.big && o.big.g === this.g) this.g.free(o.big.t, o.big.f); },
  // Do something as though this display were the whole canvas. Nothing in it may wait, as the page must never find the engine like this.
  asPanel(p, fn) { const keep = {}, { g } = this; for (const k of PANEL_KEEPS) { keep[k] = this[k]; this[k] = p.own[k]; } g.at = p.at; g.flip = p.flip; try { return fn(); } finally { g.at = null; g.flip = false; for (const k of PANEL_KEEPS) { p.own[k] = this[k]; this[k] = keep[k]; } } },
  // The panels as they stand this frame: made, resized and given their cameras
  readyPanels() {
    const P = this.panels, { g, canvas: c } = this, W = c.width, H = c.height, dot = c.clientWidth ? W / c.clientWidth : 1, now = new Set, list = []; P.blind = [];
    for (const { id, d, view, eyes, flip } of this.panelViews()) {
      now.add(id); const cam = eyes ? eyes(this.camera) : this.panels.single ? { ...this.camera } : this.displayCamera(id); let p = P.list.get(id); if (!p || p.g !== g) P.list.set(id, p = { id, g, n: 0, last: -1e9, drawn: false, own: {} }); p.d = d; p.view = view; p.flip = !!flip; p.main = id === P.layout.main; p.see = !!cam; if (!cam) { P.blind.push(id); p.n = 0; p.drawn = false; }
      const b = view.box, to = view.to, x = to ? 0 : Math.round(b[0] * W), y = to ? 0 : Math.round(b[1] * H), w = Math.max(1, to ? Math.min(W, to.width) : Math.round((b[0] + b[2]) * W) - x), h = Math.max(1, to ? Math.min(H, to.height) : Math.round((b[1] + b[3]) * H) - y); p.at = [x, H - y - h, w, h]; const k = to && to.clientWidth ? w / to.clientWidth : dot;
      p.own.canvas = { width: w, height: h, clientWidth: w / k, clientHeight: h / k }; if (cam) p.own.camera = cam; list.push(p);
    }
    for (const [id, p] of P.list) if (!now.has(id)) { this.dropPanel(p); P.list.delete(id); } return list;
  },
  // One frame: every display that is due is drawn, and then all of them are put up together, so no display shows a newer world than another without being asked to
  async stepPanels(s, now) {
    const P = this.panels, { g } = this, a = this.anim, o = this.options; if (s.mode === 'rendered') s.mode = 'preview'; if (!g.all(this.drawsWith(s.mode, s)) || !g.mayDraw()) return true;
    const list = this.readyPanels(); this.farPanels(list); const styl = ![null, 'cel'].includes(styleFor(s.mode, o)), most = styl ? 1 : 24, share = this.scaleNow(now, a.playing, false) * o.resolution, step = P.steady ? P.pace.step : 0, main = list.find(p => p.main), t0 = performance.now(), look = s.mode + JSON.stringify([styleFor(s.mode, o)]); if (P.look !== look) { P.look = look; this.n = 0; }
    if (this.n === 0) for (const p of list) p.n = 0; let drew = 0, waits = false, sum = null; P.frames++; const fresh = this.n === 0;
    list.forEach((p, i) => {
      if (!p.see || p.n >= most) return; const slow = p.view.rate || (!p.main && p.d.refresh && main && main.d.refresh > p.d.refresh ? p.d.refresh : 0), rest = p.drawn && p.n === 0 && (slow && now - p.last < 1000 / slow - 2 || !p.main && step === 3 && (P.frames + i) % 2 === 1); if (rest) { waits = true; return; }
      this.asPanel(p, () => {
        const c = this.canvas, cell = this.cellNow(s.mode), big = styl || cell > 1, k = share * p.view.scale * (p.main ? 1 : LESS[step]), w = big ? Math.ceil(c.width / cell) : Math.max(8, Math.round(c.width * k)), h = big ? Math.ceil(c.height / cell) : Math.max(8, Math.round(c.height * k)); this.live = this.live || {}; if (p.size !== w + 'x' + h) { p.size = w + 'x' + h; p.n = 0; }
        const F = this.live.F = this.liveSet(w, h, styl ? 0 : g.ms); this.traced = false; this.drawTriangles(F, { ...s, camera: this.camera }, p.n); this.shown = [F.accT, big ? [c.width / cell / w, c.height / cell / h] : [1, 1], big, [w, h]]; const t = this.drawn; sum = sum ? { ...sum, triangles: sum.triangles + t.triangles, of: sum.of + t.of } : { ...t };
      }); p.n++; p.drawn = true; if (p.n === 1) p.last = now; drew++;
    });
    if (sum) this.drawn = sum; if (drew || fresh) { await g.calm(); if (this.panels !== P) return true; this.layPanels(list); }
    if (drew) { this.n++; await g.done(); this.frameMs = performance.now() - t0; if (P.steady && fresh) P.pace.frame(this.frameMs); } const least = Math.min(most, ...list.filter(p => p.see).map(p => p.n)); if (drew) this.emit('progress', { state: least >= most ? 'done' : 'drawing', samples: least, of: most, ms: this.frameMs, displays: list.map(p => ({ id: p.id, samples: p.n, size: p.size, seen: p.see })) });
    return waits || least < most || a.playing || share < o.resolution && !!o.sharpStill;
  },
  // Put up what each display last had, with its marks and labels. Those with a canvas of their own go first, as they borrow this one on the way.
  layPanels(list = this.readyPanels()) {
    const { gl, g } = this, ready = list.filter(p => p.drawn && p.own.shown && g.held.has(p.own.shown[0])); let more = false; const lay = p => this.asPanel(p, () => { this.present(...this.shown); more = more || !!this.overDirty; });
    for (const p of list) if (p.view.to) { const t = p.view.to, x = t.getContext('2d'); if (!ready.includes(p)) { x.clearRect(0, 0, t.width, t.height); continue; } lay(p); const [, , w, h] = p.at; x.globalCompositeOperation = 'copy'; x.drawImage(this.canvas, 0, 0, w, h, 0, 0, t.width, t.height); }
    g.flat(null, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); for (const p of ready) if (!p.view.to) lay(p); this.overDirty = more; return more;
  },
  // the panel under a point, and that point in its own pixels
  panelUnder(x, y) { const at = this.displayAt(x, y); if (!at) return null; const p = this.readyPanels().find(q => q.id === at.id), b = p.view.box, c = this.canvas; return p.see ? { p, x: x - b[0] * (c.clientWidth || c.width), y: y - b[1] * (c.clientHeight || c.height), left: b[0] * (c.clientWidth || c.width), top: b[1] * (c.clientHeight || c.height) } : null; }
});

// ---- the same moment in several windows. One window leads: it runs the world and sends its state. Each window, the leader too, draws the state for one moment a little in the past,
// so a state that is on its way is not missed, and works out what lies between two states. The windows' clocks are compared by asking the leader the time and halving the round trip.
const between = (a, b, f) => { if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * f; if (Array.isArray(a) && Array.isArray(b) && a.length === b.length || ArrayBuffer.isView(a) && ArrayBuffer.isView(b) && a.length === b.length) return Array.from(a, (v, i) => between(v, b[i], f)); if (plainObject(a) && plainObject(b)) { const o = {}; for (const k in b) o[k] = k in a ? between(a[k], b[k], f) : b[k]; return o; } return f < 1 ? a : b; };
function linkWindows({ channel = 'fuse-displays', lead = false, delay = 40, lostAfter = 1000, mix = between, now = () => performance.now(), every = 1000 } = {}) {
  const own = typeof channel === 'string', ch = own ? new BroadcastChannel(channel) : channel, id = Math.random().toString(36).slice(2), kept = [], trips = [], ears = {}; let offset = lead ? 0 : null, trip = 0, heard = null, lost = false, n = 0, dead = false, timer = 0, from = null;
  const say = m => { if (!dead) ch.postMessage({ fuse: 1, ...m }); }, fire = (e, d) => { for (const f of ears[e] || []) try { f(d); } catch (x) { console.error(x); } }, ask = () => say({ t: 'time', id, a: now() }), keep = e => { let i = kept.length; while (i && kept[i - 1].n > e.n) i--; kept.splice(i, 0, e); while (kept.length > 60) kept.shift(); };
  const hear = e => {
    const m = e.data; if (dead || !m || m.fuse !== 1) return; if (lead) { if (m.t === 'time') say({ t: 'is', id: m.id, a: m.a, b: now(), by: id }); else if (m.t === 'say') fire('message', m.d); return; }
    if (m.t === 'is' && m.id === id) { const c = now(); trips.push([c - m.a, m.b - (m.a + c) / 2]); if (trips.length > 8) trips.shift(); [trip, offset] = trips.reduce((p, q) => q[0] < p[0] ? q : p); }
    else if (m.t === 'state') { if (from !== m.by) { from = m.by; kept.length = trips.length = 0; offset = null; ask(); } heard = now(); if (lost) { lost = false; fire('found'); } keep({ n: m.n, at: m.at, s: m.s }); }
    else if (m.t === 'say') fire('message', m.d); else if (m.t === 'bye' && m.by === from && !lost) { lost = true; fire('lost'); }
  };
  ch.addEventListener('message', hear); if (!lead) { ask(); let quick = 5; const again = () => { ask(); timer = setTimeout(again, quick-- > 0 ? 60 : every); if (timer.unref) timer.unref(); }; timer = setTimeout(again, 60); if (timer.unref) timer.unref(); }
  return {
    id, lead, on(e, f) { (ears[e] ||= new Set).add(f); return () => ears[e].delete(f); },
    time() { return offset == null ? null : now() + offset; }, // the leader's clock, in milliseconds; null until it has answered
    send(state) { if (!lead) throw unsure('Only the window that leads sends the state.'); const e = { n: ++n, at: now(), s: state }; say({ t: 'state', by: id, ...e }); keep({ ...e, s: typeof structuredClone === 'function' ? structuredClone(state) : state }); },
    say(d) { say({ t: 'say', d }); }, // a word to the leader from another window, or from the leader to all of them
    // the state for now: { state, at, behind }. behind: how many milliseconds the newest state is too old by, 0 when all is well. The last one is held rather than guessed at.
    read() {
      if (!lead && !lost && heard != null && now() - heard > lostAfter) { lost = true; fire('lost'); } if (!kept.length || offset == null) return null; const T = now() + offset - delay, last = kept[kept.length - 1]; if (T >= last.at) return { state: last.s, at: last.at, behind: T - last.at }; if (T <= kept[0].at) return { state: kept[0].s, at: kept[0].at, behind: 0 };
      let i = kept.length - 1; while (kept[i - 1].at > T) i--; const a = kept[i - 1], b = kept[i]; return { state: mix(a.s, b.s, b.at > a.at ? (T - a.at) / (b.at - a.at) : 1), at: T, behind: 0 };
    },
    get clockError() { return lead ? 0 : offset == null ? null : trip / 2; }, get lost() { return lost; }, // milliseconds the clock may be out by, at most
    close() { if (dead) return; if (lead) say({ t: 'bye', by: id }); dead = true; clearTimeout(timer); ch.removeEventListener('message', hear); if (own) ch.close(); }
  };
}

FuseEngine.displays = {
  read: readLayout, use: layoutInUse, pane: d => { const p = paneOf(readDisplay({ id: 'pane', ...d })); return { ...p, corners: [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => onPane(p, u, v)) }; },
  camera: (d, o) => throughPane(readDisplay({ id: 'pane', ...d }), o), where: (d, eye, point) => onDisplay(readDisplay({ id: 'pane', ...d }), eye, point), arrange: (layout, o) => arrangeFlat(readLayout(layout), o), link: linkWindows,
  // [width, height] in metres of a display that is so many inches from corner to corner; across and down are its pixels, or any two numbers in the same proportion
  size(inches, across = 16, down = 9) { const k = amount(inches, 'The diagonal', 2, 900) * .0254 / Math.hypot(amount(across, 'across', 1e-6, 1e6), amount(down, 'down', 1e-6, 1e6)); return [across * k, down * k]; }
};
