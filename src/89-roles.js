// ---- what each display is for. A game lists its roles; the player says which display plays which; what has no display of its own is shown some other way.
// kind window: the world in true perspective from the eye. kind surface: something of its own, seen by a camera of its own (look) or drawn by the page (no look).
// side: where such a display would stand. without: what to do when no display plays it: hide it, put it in a corner of the main picture, lay it over the main picture, or leave it to the world, as with a dashboard that is in the car.
const SIDES = ['left', 'right', 'above', 'below'], SURFACES = ['dashboard', 'map', 'hud', 'mirror', 'screen'], WITHOUT = ['hide', 'inset', 'over', 'world'], MOST_ROLES = 24;
const wordFrom = (v, list, what, or) => { if (v == null) return or; if (!list.includes(v)) throw unsure(`${what} must be one of ${list.join(', ')}.`); return v; };
function readLook(l, at) { if (l == null) return null; if (!plainObject(l)) throw unsure(at + 'look must say which way it looks.'); return { yaw: inTurn(amount(l.yaw, at + 'look.yaw', -3600, 3600, 0)), pitch: amount(l.pitch, at + 'look.pitch', -89, 89, 0), fov: amount(l.fov, at + 'look.fov', 5, 150, 50), offset: (l.offset == null ? [0, 0, 0] : numbers(l.offset, at + 'look.offset', 3, 1).map(Number)) }; }
function readRoles(list) {
  if (!Array.isArray(list) || !list.length || list.length > MOST_ROLES) throw unsure(`A game has from 1 to ${MOST_ROLES} roles.`); const ids = new Set, out = list.map(r => {
    if (!plainObject(r) || typeof r.id !== 'string' || !r.id || r.id.length > 60) throw unsure('Every role needs an id.'); if (ids.has(r.id)) throw unsure(`Two roles are called ${r.id}.`); ids.add(r.id); const at = `Role ${r.id}: `, kind = wordFrom(r.kind, ['window', 'surface'], at + 'kind', 'window'), box = r.box == null ? null : numbers(r.box, at + 'box', 4, 1).map(Number); if (box && !(box[2] > 0 && box[3] > 0)) throw unsure(at + 'box must be [x, y, width, height].');
    const look = readLook(r.look, at), surface = kind === 'surface' ? wordFrom(r.surface, SURFACES, at + 'surface', 'screen') : null, without = wordFrom(r.without, WITHOUT, at + 'without', 'hide'); if (kind === 'window' && without === 'inset' && !look) throw unsure(at + 'to be an inset it needs look, to say which way it sees.');
    return { id: r.id, name: wordOr(r.name, at + 'name', r.id), kind, surface, required: r.required === true, side: wordFrom(r.side, SIDES, at + 'side', null), look, without, box };
  }); if (!out.some(r => r.kind === 'window')) throw unsure('One role at least must be a window into the world.'); return out;
}
// where a display stands, as seen from the main one
function sideOf(d, main) { const v = V.sub(d.centre, main.centre), x = Math.abs(v[0]) / (d.width + main.width), y = Math.abs(v[1]) / (d.height + main.height); return x >= y ? v[0] < 0 ? 'left' : 'right' : v[1] < 0 ? 'below' : 'above'; }
// Who plays what. choice: { display id: role id, or '' for nothing }, as the player left it; displays it does not name are given what suits where they stand.
// What a game cannot do without always gets the main display if nothing else has it.
function castRoles(roles, displays, mainId, choice = {}) {
  const by = new Map(roles.map(r => [r.id, r])), on = {}, main = displays.find(d => d.id === mainId) || displays[0], used = new Set, give = (d, r) => { on[d.id] = r.id; used.add(r.id); }; for (const d of displays) if (Object.hasOwn(choice, d.id)) { const r = by.get(choice[d.id]); if (r) give(d, r); else if (choice[d.id] === '') on[d.id] = ''; }
  const first = roles.find(r => r.required && r.kind === 'window') || roles.find(r => r.kind === 'window'); if (main && on[main.id] === undefined) give(main, used.has(first.id) ? roles.find(r => r.required && !used.has(r.id)) || first : first);
  for (const d of displays) if (on[d.id] === undefined) { const side = sideOf(d, main), r = roles.find(q => !used.has(q.id) && q.side === side) || roles.find(q => !used.has(q.id) && !q.side); if (r) give(d, r); else on[d.id] = ''; }
  const need = roles.filter(r => r.required && !Object.values(on).includes(r.id)); for (const r of need) { const spare = displays.find(d => on[d.id] === '' && !Object.hasOwn(choice, d.id)), d = spare || (r === need[0] ? main : null); if (d) on[d.id] = r.id; }
  const out = {}; for (const r of roles) { const ids = displays.filter(d => on[d.id] === r.id).map(d => d.id); out[r.id] = { on: ids, how: ids.length ? 'display' : r.without }; } return { main: main ? main.id : null, displays: on, roles: out };
}
// the camera of a surface: turned and set off from the game's own
function lookFrom(c, look) { let m = c.matrix ? [...c.matrix] : M.look(c.position || [0, 0, 5], c.target || [0, 0, 0], c.up); const o = M.point(m, look.offset), a = -look.yaw * TURN / 2, b = look.pitch * TURN / 2, turn = M.mul(M.trs([0, 0, 0], [0, Math.sin(a), 0, Math.cos(a)], [1, 1, 1]), M.trs([0, 0, 0], [Math.sin(b), 0, 0, Math.cos(b)], [1, 1, 1])); m = M.mul(m, turn); m[12] = o[0]; m[13] = o[1]; m[14] = o[2]; return { matrix: m, fovY: look.fov * TURN, ...(c.near != null ? { near: c.near } : {}), ...(c.far ? { far: c.far } : {}) }; }
const CORNERS = [[.02, .03], [.7, .03], [.02, .69], [.7, .69]]; // where insets go when nobody says: the top left first

Object.assign(Engine.prototype, {
  // Who plays what now, or null when setDisplays() was given no roles: { main, displays: { id: role }, roles: { id: { on, how } } }
  displayCast() { const P = this.panels; if (!P || !P.roles) return null; return P.cast ||= castRoles(P.roles, P.layout.here, P.layout.main, P.layout.choice(P.game)); },
  // Where a display, or a role's inset, is on the canvas: [x, y, width, height] in CSS pixels, or null. For what the page draws by itself.
  displayBox(id) { const P = this.panels; if (!P) return null; const c = this.canvas, v = this.panelViews(true).find(q => q.id === id || q.role === id && !q.view.to); return v && !v.view.to ? v.view.box.map((b, i) => b * (i % 2 ? c.clientHeight || c.height : c.clientWidth || c.width)) : null; },
  // What is drawn where, once the roles are known: windows, surfaces with a camera, and insets over the main picture. all: with those the page draws by itself
  castViews(views, all) {
    const P = this.panels, cast = this.displayCast(), by = new Map(P.roles.map(r => [r.id, r])), out = [], seen = views.filter(v => { const r = by.get(cast.displays[v.id]); return r && r.kind === 'window'; }).length; P.single = seen < 2 && !P.always; let n = 0; const eyesOf = r => { const own = P.cameras[r.id]; return r.kind !== 'surface' && !own && !r.look ? null : typeof own === 'function' ? own : own ? () => own : r.look ? c => lookFrom(c, r.look) : null; };
    for (const v of views) { const r = by.get(cast.displays[v.id]); const eyes = r && r.kind === 'surface' ? eyesOf(r) : null; if (!r || r.kind === 'surface' && !eyes && !all) continue; out.push({ ...v, role: r.id, eyes, flip: r.surface === 'mirror', own: r.kind === 'surface' && !eyes }); }
    const main = views.find(v => v.id === cast.main); if (main && !main.view.to) for (const r of P.roles) { const eyes = eyesOf(r); if (cast.roles[r.id].how !== 'inset' || !eyes && !all) continue; const [x, y] = CORNERS[n++ % 4], b = main.view.box, k = r.box || [x, y, .28, .28]; out.push({ id: 'inset:' + r.id, d: {}, role: r.id, eyes, flip: r.surface === 'mirror', own: !eyes, view: { box: [b[0] + k[0] * b[2], b[1] + k[1] * b[3], k[2] * b[2], k[3] * b[3]], scale: 1 } }); }
    return out;
  }
});
FuseEngine.displays.roles = readRoles;
FuseEngine.displays.cast = (roles, layout, choice) => { const l = typeof layout.toJSON === 'function' && layout.here ? layout : layoutInUse(layout); return castRoles(readRoles(roles), l.here, l.main, choice || {}); };
FuseEngine.displays.look = (camera, look) => lookFrom(camera, readLook(look, ''));
