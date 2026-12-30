// The arithmetic of a room that is looked round and has handles in it. Nothing here draws or touches the page.
// Metres and degrees, x to the right, y up, z towards the person, as in FuseEngine.displays. A "thing" that handles go on is
// { at: [x, y, z], yaw, pitch, roll, width, height }, or only { at } for a point, which can be moved and nothing else.
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, deg = (r) => (r * 180) / Math.PI, rad = (d) => (d * Math.PI) / 180;
const wrap = (d) => { const t = ((((d + 180) % 360) + 360) % 360) - 180; return t === -180 && d > 0 ? 180 : t; };
const step = (v, by, on) => (on ? Math.round(v / by) * by : v);
const STEP = 0.01, STEP_DEG = 5;          // steps while snapping: a centimetre and five degrees
const NEAR_EDGE = 0.02, NEAR_DEG = 4;     // how near an edge or an angle of another screen has to be to be taken up
const REACH = 92, GRIP = 24;              // the handles' length in the picture, and how near a press has to be, in pixels
const RED = '#ff6b6b', GREEN = '#5fd47a', BLUE = '#6ba8ff';
const LEAST = 0.05, MOST = 20;            // the smallest and largest side of a screen

// Which way a flat thing's picture runs and faces: rolled, then leant back, then turned
function facing(t) {
  const y = rad(t.yaw || 0), p = rad(t.pitch || 0), r = rad(t.roll || 0), cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
  const turned = (a, b) => { const X = a * cr + b * sr, Y = b * cr - a * sr; return [X * cy - Y * sp * sy, Y * cp, -X * sy - Y * sp * cy]; };
  return { right: turned(1, 0), up: turned(0, 1), normal: [cp * sy, sp, cp * cy] };
}
// The corners from the top left, clockwise; and any other place on it, across and down from 0 to 1
const spotOn = (t, f, u, v) => add(t.at, add(mul(f.right, (u - 0.5) * t.width), mul(f.up, (0.5 - v) * t.height)));
const cornersOf = (t, f = facing(t)) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => spotOn(t, f, u, v));

// ---- the camera: it looks at `at` from `far` metres away, `round` radians to the right of straight in front and `up` radians above level
const UP_MOST = Math.PI / 2 - 0.001;
const orbit = (cam, dx, dy) => ({ ...cam, round: cam.round - dx * 0.008, up: Math.max(-UP_MOST, Math.min(UP_MOST, cam.up + dy * 0.008)) });
const zoom = (cam, by) => ({ ...cam, far: Math.max(0.15, Math.min(120, cam.far * by)) });
// What it sees with, for a picture of w by h: where it is, its three ways, and how many pixels a metre is at one metre
function lens(cam, w, h) {
  const cu = Math.cos(cam.up), pos = add(cam.at, mul([Math.sin(cam.round) * cu, Math.sin(cam.up), Math.cos(cam.round) * cu], cam.far)), f = unit(sub(cam.at, pos)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f);
  return { pos, f, r, u, k: (Math.min(w, h * 1.6) / 2) / Math.tan(0.42), w, h };
}
function pan(cam, w, h, dx, dy) { const L = lens(cam, w, h), by = cam.far / L.k; return { ...cam, at: add(cam.at, add(mul(L.r, -dx * by), mul(L.u, dy * by))) }; }
const ahead = (L, p) => dot(sub(p, L.pos), L.f);
// Where a place shows, with how far ahead it is. null when it is behind
function see(L, p) { const v = sub(p, L.pos), z = dot(v, L.f); return z < 1e-3 ? null : [L.w / 2 + (dot(v, L.r) * L.k) / z, L.h / 2 - (dot(v, L.u) * L.k) / z, z]; }
const ray = (L, x, y) => ({ o: L.pos, d: unit(add(mul(L.f, L.k), add(mul(L.r, x - L.w / 2), mul(L.u, L.h / 2 - y)))) });
// An outline as it shows, with whatever is behind the camera cut away
function outline(L, pts) {
  const out = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], za = ahead(L, a), zb = ahead(L, b), n = 0.005; if (za >= n) out.push(a); if ((za >= n) !== (zb >= n)) out.push(add(a, mul(sub(b, a), (n - za) / (zb - za)))); }
  return out.map((p) => see(L, p)).filter(Boolean);
}
// A camera that has all these points in the picture. where: '', 'above', 'front' or 'side'
function viewOf(pts, where, w, h) {
  const low = [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]))), high = [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i]))), size = Math.max(0.6, len(sub(high, low)));
  const look = where === 'above' ? { round: 0, up: UP_MOST } : where === 'front' ? { round: 0, up: 0 } : where === 'side' ? { round: Math.PI / 2, up: 0 } : { round: 0.5, up: 0.4 }; let cam = { at: mul(add(low, high), 0.5), far: size * 0.7, ...look };
  for (let n = 0; n < 60; n++) { const L = lens(cam, w, h), edge = Math.min(34, w / 8, h / 8); if (pts.every((p) => { const s = see(L, p); return s && s[0] >= edge && s[0] <= w - edge && s[1] >= edge && s[1] <= h - edge; })) break; cam = { ...cam, far: cam.far * 1.08 }; }
  return cam;
}

// ---- handles
// How far along a line the place is that comes nearest a line of sight. null when the two run side by side
function along(o, d, sight) { const w = sub(o, sight.o), b = dot(d, sight.d), lack = 1 - b * b; return lack < 1e-6 ? null : (b * dot(sight.d, w) - dot(d, w)) / lack; }
function meets(o, n, sight) { const go = dot(sight.d, n); if (Math.abs(go) < 1e-6) return null; const t = dot(sub(o, sight.o), n) / go; return t > 0 ? add(sight.o, mul(sight.d, t)) : null; }
function acrossIt(axis) { const e1 = unit(cross(Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], axis)); return [e1, cross(axis, e1)]; }
// The angle in degrees of a spot in the picture about an axis, growing the way a right hand's fingers curl
function angleAt(L, o, axis, x, y) { const p = meets(o, axis, ray(L, x, y)); if (!p) return null; const [e1, e2] = acrossIt(axis), v = sub(p, o); return deg(Math.atan2(dot(v, e2), dot(v, e1))); }
const edgeOn = (L, o, axis) => Math.abs(dot(axis, unit(sub(L.pos, o)))) < 0.3;
// A ring seen nearly edge on is a line in the picture. The way it runs at the spot nearest the press, and how many pixels a turn of one radian is there; null where it runs straight at the camera
function slide(L, handle, x, y) {
  const gaps = handle.line.map((p) => Math.hypot(p[0] - x, p[1] - y)), least = Math.min(...gaps); let i = 0; handle.line.forEach((p, n) => { if (gaps[n] <= least + 6 && (gaps[i] > least + 6 || p[2] < handle.line[i][2])) i = n; });
  const a = (i / (handle.line.length - 1)) * Math.PI * 2, [e1, e2] = acrossIt(handle.d), bit = 0.05, on = (t) => see(L, add(handle.o, add(mul(e1, Math.cos(t) * handle.size), mul(e2, Math.sin(t) * handle.size)))), here = on(a), next = on(a + bit); if (!here || !next) return null;
  const tx = next[0] - here[0], ty = next[1] - here[1], long = Math.hypot(tx, ty); return long / bit < 12 ? null : { x, y, tx: tx / long, ty: ty / long, perRadian: long / bit };
}
// The handles on a thing in a mode ('move', 'turn' or 'size'), as they show. They keep one size in the picture however far off it is
function handles(thing, mode, L) {
  if (!thing || !see(L, thing.at)) return []; const o = thing.at, size = (REACH * ahead(L, o)) / L.k, out = [], flat = thing.width > 0, shaft = (key, d, colour) => out.push({ kind: 'move', key, o, d, colour, line: [o, add(o, mul(d, size))].map((p) => see(L, p)) });
  if (mode === 'move' || !flat) { shaft('x', [1, 0, 0], RED); shaft('y', [0, 1, 0], GREEN); shaft('z', [0, 0, 1], BLUE); }
  else if (mode === 'turn') { // the upright, then its own right once it is turned, then the way it faces
    const yaw = rad(thing.yaw || 0), right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    for (const [key, d, sign, colour] of [['yaw', [0, 1, 0], 1, GREEN], ['pitch', right, -1, RED], ['roll', facing(thing).normal, -1, BLUE]]) { const [e1, e2] = acrossIt(d), line = []; for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; line.push(see(L, add(o, add(mul(e1, Math.cos(a) * size), mul(e2, Math.sin(a) * size))))); } out.push({ kind: 'turn', key, o, d, sign, colour, line, size }); }
  } else { const f = facing(thing), d = unit(add(mul(f.right, thing.width), mul(f.up, thing.height))); out.push({ kind: 'size', key: 'size', o, d, colour: '', line: [o, add(o, mul(d, size))].map((p) => see(L, p)) }); }
  // an arrow that points nearly at the camera is a dot: the least drag of it would send the thing a long way
  return out.filter((k) => k.line.every(Boolean) && (k.kind === 'turn' || Math.hypot(k.line[1][0] - k.line[0][0], k.line[1][1] - k.line[0][1]) >= 22));
}
function gapTo(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0; return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); }
// The handle under a spot. An arrow is taken by its outer two thirds, so that the three do not fight over the middle
function grab(list, x, y, reach = GRIP) {
  let best = null, least = reach; for (const h of list) { let d = Infinity; if (h.kind === 'turn') for (let i = 1; i < h.line.length; i++) d = Math.min(d, gapTo(x, y, h.line[i - 1], h.line[i])); else if (h.kind === 'size') d = Math.hypot(x - h.line[1][0], y - h.line[1][1]); else { const [a, b] = h.line; d = gapTo(x, y, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], b); } if (d < least) { least = d; best = h; } } return best;
}
// The start of a drag: what the thing was and where on the handle the press was. null when a drag from there could say nothing
function take(thing, handle, L, x, y) {
  const on = handle.kind === 'turn' && edgeOn(L, handle.o, handle.d), flat = on ? slide(L, handle, x, y) : null; if (on && !flat) return null; const at = flat ? 0 : handle.kind === 'turn' ? angleAt(L, handle.o, handle.d, x, y) : along(handle.o, handle.d, ray(L, x, y));
  return at == null || handle.kind === 'size' && at < 1e-3 ? null : { handle, at, flat, was: { ...thing, at: [...thing.at] } };
}
// What the thing becomes with the pointer at x, y: only what the handle changes. snap: false, true for steps, or { step, turn, near: [things], floor } to take up edges and angles as well
function pull(drag, L, x, y, snap) {
  const { handle, was } = drag, s = snap ? { step: STEP, turn: STEP_DEG, near: [], floor: null, ...(snap === true ? {} : snap) } : null;
  if (handle.kind === 'turn') { const f = drag.flat, now = f ? deg(((x - f.x) * f.tx + (y - f.y) * f.ty) / f.perRadian) : angleAt(L, handle.o, handle.d, x, y); if (now == null) return null; const v = wrap(was[handle.key] + wrap(now - drag.at) * handle.sign); return { [handle.key]: s ? snapTurn(v, handle.key, s) : v }; }
  const now = along(handle.o, handle.d, ray(L, x, y)); if (now == null) return null;
  if (handle.kind === 'size') { const least = LEAST / Math.min(was.width, was.height), most = MOST / Math.max(was.width, was.height), width = Math.max(was.width * least, Math.min(was.width * most, step(was.width * (now / drag.at), s ? s.step : 1, !!s))); return { width, height: (was.height * width) / was.width }; }
  const i = 'xyz'.indexOf(handle.key), at = [...was.at]; at[i] += now - drag.at; if (s) at[i] = snapMove({ ...was, at }, i, s); return { at };
}
// An angle that is close to another screen's, or to square, is made the same; otherwise it goes in steps
function snapTurn(v, key, s) { let best = null, least = NEAR_DEG; for (const t of [0, ...s.near.filter((n) => n.width > 0).flatMap((n) => [n[key] || 0, -(n[key] || 0)])]) { const d = Math.abs(wrap(v - t)); if (d < least) { least = d; best = t; } } return best ?? wrap(step(v, s.turn, true)); }
// Moved along one axis: a corner that comes level with a corner of another screen, or with the floor, stays there; otherwise it goes in steps
function snapMove(thing, i, s) {
  const mine = thing.width > 0 ? cornersOf(thing) : [thing.at]; let best = null, least = NEAR_EDGE; const aims = s.near.flatMap((n) => n.width > 0 ? cornersOf(n) : [n.at]).map((p) => p[i]); if (i === 1 && s.floor != null) aims.push(s.floor);
  for (const m of mine) for (const a of aims) { const d = a - m[i]; if (Math.abs(d) < least - 1e-9) { least = Math.abs(d); best = thing.at[i] + d; } } return best ?? step(thing.at[i], s.step, true);
}
// The thing under a spot: the nearest it falls inside, or a point within reach. things: [{ id, ...thing }]
function under(things, L, x, y) {
  let best = null, least = Infinity; for (const t of things) { const mid = see(L, t.at); if (!mid) continue; if (!(t.width > 0)) { if (Math.hypot(mid[0] - x, mid[1] - y) < GRIP && mid[2] < least) { best = t.id; least = mid[2]; } continue; } const shape = outline(L, cornersOf(t)); if (shape.length < 3 || mid[2] >= least) continue;
    let inside = false; for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) { const a = shape[i], b = shape[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside; } if (!inside) inside = shape.some((a, i) => gapTo(x, y, a, shape[(i + 1) % shape.length]) < 10); if (inside) { best = t.id; least = mid[2]; } } return best;
}
// The handles, drawn on a 2D canvas
function paintHandles(c, list, hot, ink = '#fff') {
  for (const g of list) { const lit = hot === g.key, colour = g.colour || ink, tip = g.line[g.line.length - 1], back = g.line[0]; c.save(); c.strokeStyle = c.fillStyle = colour; c.lineWidth = lit ? 6 : 4; c.lineJoin = c.lineCap = 'round'; c.globalAlpha = lit ? 1 : 0.9; c.beginPath(); g.line.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
    if (g.kind === 'move') { const a = Math.atan2(tip[1] - back[1], tip[0] - back[0]), r = lit ? 13 : 11; c.beginPath(); for (const t of [0, 2.4, -2.4]) c.lineTo(tip[0] + Math.cos(a + t) * r, tip[1] + Math.sin(a + t) * r); c.fill(); } else if (g.kind === 'size') { const r = lit ? 10 : 8; c.fillRect(tip[0] - r, tip[1] - r, r * 2, r * 2); } c.restore(); }
}
const gizmo = { lens, orbit, pan, zoom, viewOf, see, ray, outline, facing, corners: cornersOf, handles, grab, take, pull, under, paint: paintHandles };

// ---- the calibration grid: a box of lines round the person, seen through each screen from the eye. Lines every 10 cm, heavier every half metre.
// The front wall is level with the main screen, so on it the squares are 10 cm on the glass and a ruler can be held to them.
// Gives [ax, ay, bx, by, heavy] for each piece of line that shows on the screen, in parts of it from its top left.
function gridOn(d, layout) {
  const t = { ...d, at: d.centre }, f = facing(t), eye = layout.eye, main = layout.displays.find((q) => q.id === layout.main) || layout.displays[0], to = sub(eye, t.at), away = dot(to, f.normal), out = []; if (!(away > 1e-3)) return out;
  const z0 = Math.min(main.centre[2], eye[2] - 0.2), x0 = main.centre[0], y0 = main.centre[1], W = 1.5, H = 1, back = z0 + 3, near = 0.02;
  const line = (a, b, heavy) => { // cut at the eye's own plane, then thrown on to the glass
    let A = sub(a, eye), B = sub(b, eye), za = -dot(A, f.normal), zb = -dot(B, f.normal); if (za < near && zb < near) return; const cut = (p, q, zp, zq) => add(p, mul(sub(q, p), (near - zp) / (zq - zp))); if (za < near) { A = cut(A, B, za, zb); za = near; } else if (zb < near) { B = cut(B, A, zb, za); zb = near; }
    const put = (p, z) => { const g = add(to, mul(p, away / z)); return [dot(g, f.right) / d.width + 0.5, 0.5 - dot(g, f.up) / d.height]; }, p = put(A, za), q = put(B, zb), clip = clipLine(p, q); if (clip) out.push([...clip, heavy]);
  };
  const lots = (n) => Array.from({ length: 2 * n + 1 }, (_, i) => i - n), deep = Array.from({ length: Math.round((back - z0) * 10) + 1 }, (_, i) => i);
  for (const i of lots(W * 10)) { const x = x0 + i / 10, h = i % 5 === 0; line([x, y0 - H, z0], [x, y0 + H, z0], h); for (const y of [y0 - H, y0 + H]) line([x, y, z0], [x, y, back], h); }
  for (const i of lots(H * 10)) { const y = y0 + i / 10, h = i % 5 === 0; line([x0 - W, y, z0], [x0 + W, y, z0], h); for (const x of [x0 - W, x0 + W]) line([x, y, z0], [x, y, back], h); }
  for (const i of deep) { const z = z0 + i / 10, h = i % 5 === 0; for (const y of [y0 - H, y0 + H]) line([x0 - W, y, z], [x0 + W, y, z], h); for (const x of [x0 - W, x0 + W]) line([x, y0 - H, z], [x, y0 + H, z], h); } return out;
}
function clipLine(p, q) { let a = 0, b = 1; const d = [q[0] - p[0], q[1] - p[1]]; for (const i of [0, 1]) for (const [n, m] of [[-d[i], p[i]], [d[i], 1 - p[i]]]) { if (Math.abs(n) < 1e-12) { if (m < 0) return null; continue; } const t = m / n; if (n < 0) a = Math.max(a, t); else b = Math.min(b, t); } return a < b ? [p[0] + d[0] * a, p[1] + d[1] * a, p[0] + d[0] * b, p[1] + d[1] * b] : null; }
const CARD = [0.0856, 0.05398]; // a bank card
// The grid on a 2D canvas that shows one screen, w by h, with a bank card at true size and what to do with it
function paintGrid(c, d, layout, w, h, { words = true } = {}) {
  c.save(); c.fillStyle = 'rgba(8,10,14,.82)'; c.fillRect(0, 0, w, h); const lines = gridOn(d, layout); for (const heavy of [false, true]) { c.beginPath(); for (const [ax, ay, bx, by, on] of lines) if (on === heavy) { c.moveTo(ax * w, ay * h); c.lineTo(bx * w, by * h); } c.strokeStyle = heavy ? '#ffd166' : 'rgba(140,200,255,.55)'; c.lineWidth = heavy ? Math.max(2, h / 400) : Math.max(1, h / 1000); c.stroke(); }
  const cw = (CARD[0] / d.width) * w, ch = (CARD[1] / d.height) * h, x = (w - cw) / 2, y = (h - ch) / 2; c.fillStyle = 'rgba(8,10,14,.9)'; c.strokeStyle = '#7ef0c8'; c.lineWidth = Math.max(2, h / 400); c.beginPath(); c.roundRect(x, y, cw, ch, cw * 0.037); c.fill(); c.stroke();
  if (words) { const s = Math.max(12, Math.min(26, h / 45)); c.fillStyle = '#eaf1f1'; c.textAlign = 'center'; c.font = `600 ${s}px system-ui, sans-serif`; c.fillText(d.name, w / 2, y - s * 1.6, w * 0.9); c.font = `${s}px system-ui, sans-serif`; c.fillText('A bank card held here should just cover this box', w / 2, y + ch + s * 1.8, w * 0.9); } c.restore();
}
