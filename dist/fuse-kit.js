// Fuse Kit, part of Fuse Engine 0.10.0. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
(function (root) {
'use strict';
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

// Finding the monitors, a first guess at how big they are, where the layout is kept, and a window for each display while a game runs.
// Browsers tell nobody the real size of a monitor. So: a guess from its dots, then the person types the diagonal and checks it with the grid.
const GUESS = { '1366x768': 15.6, '1920x1080': 24, '1920x1200': 24, '2560x1080': 29, '2560x1440': 27, '2560x1600': 16, '2880x1800': 15.4, '2880x2560': 27.6, '3440x1440': 34, '3840x1600': 38, '3840x2160': 27, '5120x1440': 49, '5120x2160': 40, '5120x2880': 27 };
const INCH = 0.0254, UNKNOWN = INCH / 96;
const STORE = 'fuse-displays'; // one key for every Fuse game and tool on the site
function sizeGuess(across, down) { const key = `${Math.max(across, down)}x${Math.min(across, down)}`, inches = GUESS[key]; if (!inches) return null; const k = (inches * INCH) / Math.hypot(across, down); return [across * k, down * k]; }
// What a browser says of a screen, as this kit uses it. id: its name and its dots, as nothing better is given
function readScreen(s, i, all) {
  const ratio = s.devicePixelRatio || 1, across = Math.round(s.width * ratio), down = Math.round(s.height * ratio), base = `${(s.label || 'screen').slice(0, 120)}|${across}x${down}`, twins = all.filter((q) => (q.label || 'screen') === (s.label || 'screen') && q.width === s.width && q.height === s.height).sort((a, b) => (a.left ?? 0) - (b.left ?? 0) || (a.top ?? 0) - (b.top ?? 0)), n = twins.indexOf(s);
  return { id: n > 0 ? `${base}|${n + 1}` : base, name: s.label || `Screen ${i + 1}`, left: s.left ?? s.availLeft ?? 0, top: s.top ?? s.availTop ?? 0, width: s.width, height: s.height, ratio, pixels: [across, down], main: !!s.isPrimary, screen: s };
}
const monitors = {
  // Can this browser list them? Chrome and Edge on a computer can, after asking. Firefox and Safari cannot
  can: (win = window) => 'getScreenDetails' in win,
  // Every monitor, or only the one this window is on where the browser cannot say or was told no. Must be called from a press, as the browser may ask
  async find(win = window) {
    if (monitors.can(win)) try { const d = await win.getScreenDetails(), all = [...d.screens]; return { all: all.map(readScreen), whole: true, watch: (f) => { d.addEventListener('screenschange', f); return () => d.removeEventListener('screenschange', f); } }; } catch { /* told no: the one it is on */ }
    const s = win.screen, one = { width: s.width, height: s.height, left: s.availLeft ?? 0, top: s.availTop ?? 0, devicePixelRatio: win.devicePixelRatio, isPrimary: true }; return { all: [readScreen(one, 0, [one])], whole: false, watch: () => () => { } };
  },
  // A layout to begin with: flat on the wall as the desktop has them, each at the size it is taken to be, meeting the main one where their edges meet
  layout(list, eye = [0, 0, 0.6]) {
    const main = list.find((m) => m.main) || list[0], size = (m) => sizeGuess(...m.pixels) || [m.width * UNKNOWN, m.height * UNKNOWN], [mw, mh] = size(main), k = mw / main.width;
    const displays = list.map((m) => { const [w, h] = size(m); let x = (m.left - main.left) * k, y = (m.top - main.top) * k; // its top left, from the main one's
      if (m !== main) { if (m.left + m.width <= main.left + 2) x = (m.left + m.width - main.left) * k - w; else if (m.left < main.left + main.width - 2) { if (m.top + m.height <= main.top + 2) y = (m.top + m.height - main.top) * k - h; } }
      return { id: m.id, name: m.name, centre: [x + w / 2 - mw / 2, mh / 2 - y - h / 2, 0], yaw: 0, pitch: 0, roll: 0, width: w, height: h, pixels: [...m.pixels], refresh: null, role: '', measured: false }; });
    return { format: 'fuse-displays', version: 1, eye: [...eye], main: main.id, displays, games: {} };
  },
  // The layout with any monitor it did not know put in beside the rest. What the person has set is not touched
  join(layout, list) { const known = new Set(layout.displays.map((d) => d.id)), fresh = list.filter((m) => !known.has(m.id)); if (!fresh.length) return layout; const made = monitors.layout(list), right = Math.max(...layout.displays.map((d) => d.centre[0] + d.width / 2)); let x = right + 0.02; return { ...layout, displays: [...layout.displays, ...made.displays.filter((d) => !known.has(d.id)).map((d) => { const c = [x + d.width / 2, layout.displays[0].centre[1], 0]; x += d.width + 0.02; return { ...d, centre: c }; })].slice(0, 16) }; },
  // For browsers that cannot list them: a small window to drag on to a monitor, which reads that one when its button is pressed. null if it was shut or could not be opened
  ask(win = window, page = '') {
    const w = win.open(page, 'fuse-display-ask', 'popup,width=460,height=260'); if (!w) return Promise.resolve(null);
    return new Promise((done) => { let over = false; const end = (v) => { if (over) return; over = true; clearInterval(t); try { w.close(); } catch { /* shut already */ } done(v); }, t = setInterval(() => { if (w.closed) end(null); }, 300);
      const fill = () => { const q = w.document, b = q.createElement('button'), p = q.createElement('p'); q.title = 'Which screen?'; Object.assign(q.body.style, { margin: 0, height: '100vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: '16px', background: '#11161b', color: '#eaf1f1', font: '18px system-ui,sans-serif', textAlign: 'center' }); p.textContent = 'Drag this window on to the screen to add, then press the button.'; Object.assign(p.style, { margin: '0 20px' }); b.textContent = 'It is on that screen now'; Object.assign(b.style, { font: '600 18px system-ui,sans-serif', padding: '12px 20px', border: 0, borderRadius: '10px', background: '#7ef0c8', color: '#0b0e10' }); q.body.replaceChildren(p, b); b.onclick = () => { const s = w.screen, one = { width: s.width, height: s.height, left: s.availLeft ?? 0, top: s.availTop ?? 0, devicePixelRatio: w.devicePixelRatio }, mine = win.screen, got = readScreen(one, 0, [one]); end({ ...got, same: s.width === mine.width && s.height === mine.height && one.left === (mine.availLeft ?? 0) && one.top === (mine.availTop ?? 0) }); }; };
      if (page && (w.document.readyState !== 'complete' || w.location.href === 'about:blank')) w.addEventListener('load', fill, { once: true }); else fill(); });
  },
  size: sizeGuess
};

// The layout on this device, shared by every Fuse game and tool that is served from the same address. named: others that were put by under a name
const store = {
  key: STORE,
  read(where = globalThis.localStorage) { try { const s = JSON.parse(where.getItem(STORE)); return s && s.v === 1 && s.layout ? { layout: s.layout, named: s.named && typeof s.named === 'object' ? s.named : {} } : { layout: null, named: {} }; } catch { return { layout: null, named: {} }; } },
  write(change, where = globalThis.localStorage) { const now = store.read(where); try { where.setItem(STORE, JSON.stringify({ v: 1, layout: now.layout, named: now.named, ...change })); return true; } catch { return false; } },
  save: (layout, where) => store.write({ layout: typeof layout.toJSON === 'function' ? layout.toJSON() : layout }, where),
  // told when another window or tab has changed it
  watch(f, win = window) { const g = (e) => { if (e.key === STORE) f(store.read()); }; win.addEventListener('storage', g); return () => win.removeEventListener('storage', g); }
};

const grid = { lines: gridOn, paint: paintGrid, card: CARD };

// ---- a game over several displays: one engine in the game's own window, which is the main display, and a window of its own for each other one.
// { engine, layout, roles, game, paint: { role: (context, width, height, scale) => ... }, page, title, fill, onChange }
// page: an empty page of the site to open in the windows, where the site's rules do not allow a blank one. fill: what to put on the whole of the main display.
// Without an engine there is only what is painted: the calibration grid uses it so.
function stage({ engine = null, layout, roles = null, cameras = {}, game = '', paint = {}, page = '', title = 'Display', fill = null, onChange = () => { }, win = window }) {
  const open = new Map(), left = new Set(), offs = []; let dead = false, gridUp = false, screens = null, last = '';
  const others = () => layout.all.filter((d) => d.id !== layout.main), whole = (n) => Math.max(1, Math.round(n)), all = () => ({ open: [...open.keys()], waiting: others().filter((d) => !open.has(d.id) && there(d.id)).length }), there = (id) => !screens || screens.all.some((m) => m.id === id);
  const tell = (e) => { try { onChange({ mainGone: false, ...e, ...all() }); } catch (x) { console.error(x); } };
  // Which part of its monitor a picture covers, so that a window that does not fill it is still a true hole in the glass. null: all of it, or the browser does not say
  function partOf(w, d, box) {
    const m = screens && screens.all.find((q) => q.id === d.id), W = m ? m.width : w.screen.width, H = m ? m.height : w.screen.height, left = m ? m.left : w.screen.availLeft ?? 0, top = m ? m.top : w.screen.availTop ?? 0, b = box || { left: 0, top: 0, width: w.innerWidth, height: w.innerHeight }; if (b.width >= W - 2 && b.height >= H - 2) return null;
    const full = !!w.document.fullscreenElement, side = full ? 0 : Math.max(0, (w.outerWidth - w.innerWidth) / 2), x = ((full ? 0 : w.screenX + side - left) + b.left) / W, y = ((full ? 0 : w.screenY + Math.max(0, w.outerHeight - w.innerHeight - side) - top) + b.top) / H, p = [x, y, b.width / W, b.height / H].map((n) => Math.round(n * 1e4) / 1e4); return p.every(Number.isFinite) && p[0] >= 0 && p[1] >= 0 && p[2] > 0 && p[3] > 0 && p[0] + p[2] <= 1.001 && p[1] + p[3] <= 1.001 ? [p[0], p[1], Math.min(p[2], 1 - p[0]), Math.min(p[3], 1 - p[1])] : null;
  }
  function views() { const out = {}; for (const d of layout.here) { const o = open.get(d.id), box = o ? null : d.id === layout.main ? engine.canvas.getBoundingClientRect() : null, part = o ? partOf(o.win, d) : box && partOf(win, d, box); if (o) out[d.id] = { to: o.canvas, ...(part ? { part } : {}), ...(o.rate ? { rate: o.rate } : {}) }; else if (box) out[d.id] = { box: [0, 0, 1, 1], ...(part ? { part } : {}) }; } return out; }
  function say(force) { if (dead || !engine) return; const v = views(), key = JSON.stringify(Object.entries(v).map(([id, q]) => [id, q.part, q.rate, !!q.to])); if (force || key !== last) { last = key; engine.setDisplays({ layout, roles, cameras, game, views: v }); } }
  function shape(o) { const r = o.win.devicePixelRatio || 1, w = whole(o.win.innerWidth * r), h = whole(o.win.innerHeight * r); for (const c of [o.canvas, o.over]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } if (engine) engine.redraw(); paintAll(); }
  function drop(id) { const o = open.get(id); if (!o) return; open.delete(id); left.add(id); o.gone = true; if (layout.get(id) && id !== layout.main) layout.away(id); say(true); knobs(); }
  const knobs = () => { for (const o of open.values()) if (o.knob && !o.win.closed) o.knob(); };
  const shut = (id) => { const o = open.get(id); if (!o) return; o.gone = true; open.delete(id); try { o.win.close(); } catch { /* shut already */ } };
  function openOn(d) {
    if (open.has(d.id)) return true; const m = screens && screens.all.find((q) => q.id === d.id), spot = m ? `left=${m.left},top=${m.top},width=${m.width},height=${m.height}` : 'width=960,height=540', w = win.open(page, `fuse-display-${d.id}`.replace(/[^\w-]/g, '_'), `popup,${m ? 'fullscreen,' : ''}${spot}`); if (!w) return false;
    const o = { id: d.id, win: w, rate: 0, gone: false, canvas: null, over: null, page: null }; open.set(d.id, o);
    const begin = () => {
      if (o.gone || w.closed || o.canvas) return; const q = w.document, make = (tag, look, more) => { const e = Object.assign(q.createElement(tag), more); Object.assign(e.style, look); q.body.append(e); return e; }, cover = { position: 'fixed', inset: '0', width: '100%', height: '100%', display: 'block' };
      q.title = `${d.name} · ${title}`; Object.assign(q.body.style, { margin: 0, background: '#000', overflow: 'hidden', height: '100vh' }); q.body.replaceChildren(); o.canvas = make('canvas', cover); o.over = make('canvas', { ...cover, pointerEvents: 'none' }); o.page = make('div', cover);
      const b = make('button', { position: 'fixed', left: '50%', bottom: '8%', transform: 'translateX(-50%)', padding: '14px 22px', font: '600 18px system-ui,sans-serif', color: '#0b0e10', background: '#7ef0c8', border: '0', borderRadius: '10px', cursor: 'pointer' }, { type: 'button', textContent: m ? 'Fill this screen' : `Drag this window on to ${d.name}, then press here to fill it` }), filled = () => !!q.fullscreenElement || w.innerWidth >= w.screen.width - 2 && w.innerHeight >= w.screen.height - 2, ask = b.textContent, knob = () => { const full = filled(), more = others().some((d) => !open.has(d.id) && !left.has(d.id) && there(d.id)); b.textContent = full ? 'Open the next screen' : ask; b.style.display = full && !more ? 'none' : ''; q.body.style.cursor = full && !more ? 'none' : ''; }, tidy = () => { knob(); shape(o); say(); }; o.knob = knob; // it stays while another display waits for a press
      b.onclick = () => { const f = q.documentElement.requestFullscreen; if (f && !filled()) f.call(q.documentElement).catch(() => { }); S.openNext(); };
      w.addEventListener('resize', tidy); q.addEventListener('fullscreenchange', tidy); w.addEventListener('pagehide', () => { if (!o.gone) { drop(d.id); tell({ why: 'closed', ids: [d.id] }); } });
      for (const k of ['keydown', 'keyup']) w.addEventListener(k, (e) => { if (!e.isTrusted || q.activeElement === b && (e.key === 'Enter' || e.key === ' ')) return; const c = new win.KeyboardEvent(k, { key: e.key, code: e.code, location: e.location, repeat: e.repeat, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true }); (win.document.activeElement || win.document.body).dispatchEvent(c); if (c.defaultPrevented) e.preventDefault(); });
      let t0 = 0, n = 0; const beat = (t) => { if (o.gone || w.closed || dead) return; if (!t0) t0 = t; if (++n === 61) { const hz = 60000 / (t - t0); o.rate = hz > 20 && hz < 58 ? Math.round(hz) : 0; say(); return; } w.requestAnimationFrame(beat); }; w.requestAnimationFrame(beat); // how fast this monitor is: only a slower one matters
      layout.back(d.id); say(true); tidy(); knobs(); tell({ why: 'opened', ids: [d.id] });
    };
    if (page && (w.document.readyState !== 'complete' || w.location.href === 'about:blank')) w.addEventListener('load', begin, { once: true }); else begin(); return true;
  }
  function paintAll() { if (dead) return; const cast = engine ? engine.displayCast() : null; for (const o of open.values()) { const d = layout.get(o.id); if (!d || !o.over) continue; const x = o.over.getContext('2d'); x.clearRect(0, 0, o.over.width, o.over.height); if (gridUp) { S.drawGrid(o.over, o.id); continue; } const f = cast && paint[cast.displays[o.id]]; if (f) f(x, o.over.width, o.over.height, o.win.devicePixelRatio || 1); } }
  // The monitors have changed. Losing a side one is told and played on; losing the main one moves the game's own picture to another, and mainGone says to pause
  async function changed() {
    const got = await monitors.find(win); if (dead || !got.whole) return; screens = { ...screens, all: got.all }; const lost = layout.all.filter((d) => d.here && !there(d.id)), was = layout.main, gone = lost.some((d) => d.id === was); for (const d of lost) { shut(d.id); layout.away(d.id); }
    if (gone) shut(layout.main); else for (const d of layout.all) if (!d.here && there(d.id) && d.id === layout.toJSON().main) { shut(d.id); layout.back(d.id); if (was !== d.id) layout.away(was); } say(true); tell({ why: lost.length ? 'away' : 'monitors', ids: lost.map((d) => d.id), mainGone: gone });
  }
  const S = {
    layout, get open() { return [...open.keys()]; }, get waiting() { return all().waiting; }, get windows() { return new Map([...open].map(([id, o]) => [id, o.win])); },
    // the element over the picture of a display that has a window, for a surface made of ordinary page parts
    pageOf: (id) => open.get(id)?.page || null,
    // From a press. Finds the monitors, then opens what the browser allows for one press; `waiting` says how many are left, and each "Fill this screen" opens the next
    async start() {
      if (!screens) { const got = await monitors.find(win); if (dead) return all(); if (got.whole) { screens = got; offs.push(got.watch(() => { changed(); })); } }
      if (fill && fill.requestFullscreen) { const m = screens && screens.all.find((q) => q.id === layout.main); try { fill.requestFullscreen(m ? { screen: m.screen } : {}).catch(() => { }); } catch { /* not allowed here */ } } for (const d of others()) if (there(d.id) && !openOn(d)) break; return all();
    },
    openNext() { for (const d of others()) if (!open.has(d.id) && there(d.id)) return openOn(d); return true; },
    frame: paintAll, drawGrid(canvas, id = layout.main) { const d = layout.get(id); if (d) paintGrid(canvas.getContext('2d'), d, layout.toJSON(), canvas.width, canvas.height); }, grid(on) { gridUp = on !== false; paintAll(); },
    close() { if (dead) return; for (const id of [...open.keys()]) shut(id); dead = true; clearInterval(timer); win.removeEventListener('pagehide', S.close); for (const f of offs) f(); }
  };
  for (const d of others()) layout.away(d.id); offs.push(layout.on((e) => { if (e.why === 'moved' || e.why === 'role' || e.why === 'main') { say(true); paintAll(); } })); say(true);
  const timer = win.setInterval(() => { for (const o of [...open.values()]) if (o.win.closed) { drop(o.id); tell({ why: 'closed', ids: [o.id] }); } say(); }, 400); win.addEventListener('pagehide', S.close); return S;
}

// The editor where a person lays out their monitors: a room to look round with the screens standing in it, handles to move, turn and size them,
// number fields for the same, what each one is for in a game, and the grid that checks it all. Its look is set by the page through the --fuse-… variables.
const LOOK = `.fuse-displays{--p:var(--fuse-accent,#7ef0c8);--on-p:var(--fuse-on-accent,#0b0e10);--b:var(--fuse-surface,#11161b);--b2:var(--fuse-raised,#1a2127);--t:var(--fuse-text,#eaf1f1);--q:var(--fuse-quiet,#a9b7b9);--l:var(--fuse-line,#39464c);color:var(--t);font:var(--fuse-font,15px/1.45 system-ui,sans-serif);container-type:inline-size;min-width:0}
.fuse-displays *{box-sizing:border-box}.fuse-displays .fd-in{display:grid;gap:12px}.fuse-displays .fd-room{position:relative;min-height:260px;height:44vh;border:1px solid var(--l);border-radius:12px;overflow:hidden;background:var(--b)}.fuse-displays canvas.fd-view{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;outline-offset:-3px}.fuse-displays .fd-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.fuse-displays .fd-room .fd-bar{position:absolute;left:8px;right:8px;pointer-events:none}.fuse-displays .fd-room .fd-bar>*{pointer-events:auto}.fuse-displays .fd-top{top:8px}.fuse-displays .fd-foot{bottom:8px}
.fuse-displays button,.fuse-displays select,.fuse-displays input:not([type=checkbox]){min-height:36px;border:1px solid var(--l);border-radius:8px;background:var(--b2);color:inherit;font:inherit;padding:0 11px;max-width:100%}.fuse-displays button{cursor:pointer}.fuse-displays button[aria-pressed=true],.fuse-displays .fd-main{background:var(--p);color:var(--on-p);border-color:transparent}.fuse-displays button:disabled{opacity:.5;cursor:default}.fuse-displays :focus-visible{outline:2px solid var(--p);outline-offset:2px}.fuse-displays .fd-side{display:grid;gap:14px;align-content:start;min-width:0}.fuse-displays fieldset{border:1px solid var(--l);border-radius:12px;margin:0;padding:10px 12px 12px;min-width:0}.fuse-displays legend{padding:0 6px;font-weight:600}.fuse-displays .fd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:8px 10px}.fuse-displays label{display:grid;gap:3px;color:var(--q);font-size:.9em;min-width:0}.fuse-displays label input:not([type=checkbox]),.fuse-displays label select{color:var(--t);width:100%}.fuse-displays label.fd-tick{display:flex;align-items:center;gap:8px;min-height:36px;color:var(--t)}.fuse-displays p{margin:0;color:var(--q)}.fuse-displays .fd-wide{grid-column:1/-1}.fuse-displays .fd-say:empty{display:none}
@container (min-width:860px){.fuse-displays .fd-in{grid-template-columns:minmax(0,1.5fr) minmax(320px,1fr);align-items:start}.fuse-displays .fd-room{height:min(68vh,720px)}}
.fuse-displays-check{position:fixed;inset:0;z-index:2147483000;background:#080a0e;color:#eaf1f1;font:15px/1.45 system-ui,sans-serif}.fuse-displays-check canvas{position:absolute;inset:0;width:100%;height:100%}`;
const YOU = 'you', WAYS = { display: 'on a display', hide: 'not shown', inset: 'in a corner of the main picture', over: 'over the main picture', world: 'in the world itself' };
const el = (tag, more = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(more)) { if (k === 'on') for (const [n, f] of Object.entries(v)) e.addEventListener(n, f); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); } e.append(...kids.filter((k) => k != null)); return e; };
const tidy = (n, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d);

// editor({ host, lib, layout, roles, game, keep, page, onChange })
// host: the element to fill. lib: FuseEngine (the page's own if left out). layout: what to start from (the one kept on this device if left out). roles and game: to ask what each is for.
// keep: false to leave the device's own copy alone.
function editor({ host, lib = globalThis.FuseEngine, layout = null, roles = null, game = '', keep = true, page = '', onChange = () => { }, win = window }) {
  const D = lib.displays, jobs = roles && D.roles(roles), old = keep ? store.read(win.localStorage) : { layout: null, named: {} }, first = () => monitors.layout([readScreen({ width: win.screen.width, height: win.screen.height, devicePixelRatio: win.devicePixelRatio, isPrimary: true, left: win.screen.availLeft, top: win.screen.availTop }, 0, [])]);
  const good = (l) => { try { return l && D.read(l); } catch { return null; } }; let now = good(layout) || good(old.layout) || D.read(first()), named = old.named, sel = now.main, mode = 'move', snap = true, gridded = false, cam = null, hot = null, drag = null, dead = false, frame = 0, check = null, touched = !!(good(layout) || good(old.layout)), endCheck = null; const past = [];
  const things = () => [...now.displays.map((d) => ({ ...d, at: d.centre })), { id: YOU, at: now.eye }], picked = () => things().find((t) => t.id === sel), one = () => now.displays.find((d) => d.id === sel);

  // ---- the page
  const style = document.getElementById('fuse-displays-look') || document.head.appendChild(el('style', { id: 'fuse-displays-look', textContent: LOOK })); void style;
  const button = (text, run, more = {}) => el('button', { type: 'button', textContent: text, on: { click: run }, ...more }), view = el('canvas', { className: 'fd-view', tabIndex: 0, role: 'application', 'aria-label': 'Your screens in the room. Drag to look round. Arrow keys move the chosen screen, Page Up and Page Down bring it nearer or send it back.' }), say = el('p', { className: 'fd-say', role: 'status' });
  const modes = ['move', 'turn', 'size'].map((m) => button({ move: 'Move', turn: 'Turn', size: 'Resize' }[m], () => setMode(m), { title: { move: 'Move (W)', turn: 'Turn (E)', size: 'Resize (R)' }[m] })), snapBox = el('input', { type: 'checkbox', checked: true, on: { change: () => { snap = snapBox.checked; } } }), gridBtn = button('Grid', () => { gridded = !gridded; show(); }, { title: 'Cast the grid across the screens here' });
  const room = el('div', { className: 'fd-room' }, view, el('div', { className: 'fd-bar fd-top' }, ...modes, el('label', { className: 'fd-tick' }, snapBox, 'Snap'), gridBtn), el('div', { className: 'fd-bar fd-foot' }, ...[['From above', 'above'], ['From the front', 'front'], ['From the side', 'side'], ['See it all', '']].map(([t, w]) => button(t, () => { look(w); }))));
  const list = el('div', { className: 'fd-bar', role: 'group', 'aria-label': 'Screens' }), fields = el('fieldset'), rolesBox = el('fieldset'), keepBox = el('fieldset'), undoBtn = button('Undo', undo);
  const root = el('div', { className: 'fuse-displays' }, el('div', { className: 'fd-in' }, el('div', { className: 'fd-side' }, room, say), el('div', { className: 'fd-side' }, el('div', { className: 'fd-bar' }, button(monitors.can(win) ? 'Find my screens' : 'Add a screen', find, { className: 'fd-main' }), monitors.can(win) ? null : button('Start again', restart), undoBtn, button('Check with the grid', checkGrid)), list, fields, jobs ? rolesBox : null, keep ? keepBox : null))); host.append(root);
  const tellAll = (text) => { say.textContent = text; };

  // ---- changes
  function set(next, { quiet = false, was = null } = {}) { const before = was || JSON.stringify(now); now = D.read(next); if (JSON.stringify(now) === before) return; if (!quiet) { past.push(before); if (past.length > 60) past.shift(); } touched = true; if (!now.displays.some((d) => d.id === sel) && sel !== YOU) sel = now.main; if (keep && !quiet) save(); if (check) check.layout.replace(now); show(); if (!quiet) try { onChange(D.read(now)); } catch (e) { console.error(e); } }
  function save() { if (!store.save(now, win.localStorage)) tellAll('This browser would not keep the layout. It will last until the page is closed.'); }
  function undo() { const p = past.pop(); if (!p) return; now = D.read(p); if (!one() && sel !== YOU) sel = now.main; if (keep) save(); if (check) check.layout.replace(now); show(); onChange(D.read(now)); }
  const put = (change, how) => { if (sel === YOU) { if (change.at) set({ ...now, eye: change.at }, how); return; } const { at, ...rest } = change; set({ ...now, displays: now.displays.map((d) => d.id === sel ? { ...d, ...rest, ...(at ? { centre: at } : {}), ...('width' in rest || 'height' in rest ? { measured: how && how.measured || false } : {}) } : d) }, how); };
  function setMode(m) { mode = m; show(); } function pick(id) { sel = id; show(); }
  function look(where) { const r = view.getBoundingClientRect(); cam = viewOf([...now.displays.flatMap((d) => cornersOf({ ...d, at: d.centre })), now.eye], where, r.width || 600, r.height || 400); draw(); }
  async function find() {
    if (!monitors.can(win)) { tellAll('Drag the small window on to the screen to add, then press its button.'); const m = await monitors.ask(win, page); if (dead) return; if (!m) { tellAll('Nothing was added. If no small window came up, allow pop-ups for this site.'); return; } if (m.same && now.displays.length) { tellAll('That is the screen this page is on, which is here already.'); return; } let id = m.id, n = 2; while (now.displays.some((d) => d.id === id)) id = `${m.id}|${n++}`; const next = monitors.join(now, [{ ...m, id, name: `Screen ${now.displays.length + 1}`, main: false }]); sel = id; set(next); look(''); tellAll('Added. Type its diagonal in inches, then put it where it stands.'); return; }
    const got = await monitors.find(win); if (dead) return; if (!got.whole) { tellAll('The browser was told not to say what screens there are. Allow "window management" for this site to find them.'); return; }
    const fresh = !touched || now.displays.length === 1 && now.displays[0].id.startsWith('screen|'); set(fresh ? { ...monitors.layout(got.all), games: now.games } : monitors.join(now, got.all)); look(''); tellAll(`${got.all.length === 1 ? 'One screen' : `${got.all.length} screens`} found. Their sizes are guesses: type each diagonal in inches, then put them where they stand.`);
  }
  function restart() { set({ ...first(), games: now.games }); look(''); }

  // ---- the panel
  function number(label, value, unitName, change, more = {}) { const i = el('input', { type: 'number', step: 'any', value, on: { change: () => { const v = Number(i.value); if (i.value === '' || !Number.isFinite(v)) { show(); return; } try { change(v); } catch { tellAll(`${label}: that is outside what a screen can be.`); show(); } } }, ...more }); return el('label', {}, `${label} (${unitName})`, i); }
  let shownAs = ''; const focusKey = () => { const a = root.contains(document.activeElement) ? document.activeElement : null; return a && a.dataset ? a.dataset.k : ''; };
  function show() {
    if (dead) return; modes.forEach((b, i) => b.setAttribute('aria-pressed', String(['move', 'turn', 'size'][i] === mode))); gridBtn.setAttribute('aria-pressed', String(gridded)); undoBtn.disabled = !past.length; draw(); const key = JSON.stringify([now, sel, named]); if (key === shownAs || drag) return; shownAs = key; const held = focusKey();
    list.replaceChildren(...now.displays.map((d) => button(d.name + (d.id === now.main ? ' (main)' : ''), () => pick(d.id), { 'aria-pressed': String(sel === d.id), 'data-k': 's:' + d.id })), button('Your eyes', () => pick(YOU), { 'aria-pressed': String(sel === YOU), 'data-k': 's:' + YOU }));
    const t = picked(), d = one(), cm = (i, label) => number(label, tidy(t.at[i] * 100), 'cm', (v) => { const at = [...t.at]; at[i] = v / 100; put({ at }); }, { 'data-k': 'at' + i }), turn = (k, label) => number(label, tidy(d[k]), '°', (v) => put({ [k]: v }), { 'data-k': k });
    if (!d) fields.replaceChildren(el('legend', { textContent: 'Your eyes' }), el('div', { className: 'fd-grid' }, cm(0, 'Across'), cm(1, 'Up'), cm(2, 'Back'), el('p', { className: 'fd-wide', textContent: 'Where your eyes are when you sit to play. Measured from the middle of the wall your main screen hangs on.' })));
    else {
      const diagonal = Math.hypot(d.width, d.height) / INCH; fields.replaceChildren(el('legend', { textContent: d.name }), el('div', { className: 'fd-grid' },
        el('label', { className: 'fd-wide' }, 'Name', el('input', { value: d.name, maxLength: 80, 'data-k': 'name', on: { change: (e) => put({ name: e.target.value.trim() || d.name }) } })),
        number('Diagonal', tidy(diagonal, 2), 'inches', (v) => { if (!(v >= 3 && v <= 400)) throw 0; const k = v / diagonal; put({ width: d.width * k, height: d.height * k }, { measured: true }); }, { 'data-k': 'inches', min: 3 }), number('Width', tidy(d.width * 100, 2), 'cm', (v) => put({ width: v / 100 }, { measured: true }), { 'data-k': 'width' }), number('Height', tidy(d.height * 100, 2), 'cm', (v) => put({ height: v / 100 }, { measured: true }), { 'data-k': 'height' }),
        cm(0, 'Across'), cm(1, 'Up'), cm(2, 'Forward'), turn('yaw', 'Turned'), turn('pitch', 'Leant back'), turn('roll', 'Rolled'),
        el('label', { className: 'fd-tick fd-wide' }, el('input', { type: 'checkbox', checked: d.id === now.main, disabled: d.id === now.main, 'data-k': 'main', on: { change: () => set({ ...now, main: d.id }) } }), 'This is my main screen'), el('p', { className: 'fd-wide', textContent: d.measured ? 'The size is one you gave.' : 'The size is a guess, as browsers do not say how big a screen is. Type its diagonal in inches.' }),
        now.displays.length > 1 ? button('Remove this screen', () => { const left = now.displays.filter((q) => q.id !== d.id); set({ ...now, displays: left, main: now.main === d.id ? left[0].id : now.main }); }) : null));
    }
    if (jobs) { const mine = (now.games[game] || {}), cast = D.cast(jobs, now, mine), by = Object.fromEntries(jobs.map((r) => [r.id, r])); rolesBox.replaceChildren(el('legend', { textContent: 'What each screen is for' }), el('div', { className: 'fd-grid' }, ...now.displays.map((q) => { const got = cast.displays[q.id], s = el('select', { 'data-k': 'r:' + q.id, on: { change: () => { const next = { ...mine }; if (s.value === '*') delete next[q.id]; else next[q.id] = s.value.slice(1); set({ ...now, games: { ...now.games, [game]: next } }); } } }, el('option', { value: '*', textContent: `As the game suggests${!(q.id in mine) && got ? `: ${by[got].name}` : ''}` }), ...jobs.map((r) => el('option', { value: '=' + r.id, textContent: r.name })), el('option', { value: '=', textContent: 'Nothing' })); s.value = q.id in mine && (mine[q.id] === '' || by[mine[q.id]]) ? '=' + mine[q.id] : '*'; return el('label', {}, q.name, s); }), ...[jobs.filter((r) => cast.roles[r.id].how !== 'display')].filter((l) => l.length).map((l) => el('p', { className: 'fd-wide', textContent: `With no screen of their own: ${l.map((r) => `${r.name}, ${WAYS[r.without]}`).join('; ')}.` })))); }
    if (keep) { const names = Object.keys(named).sort(), choose = el('select', { 'aria-label': 'Kept layouts', 'data-k': 'kept' }, ...names.map((n) => el('option', { value: n, textContent: n }))), name = el('input', { placeholder: 'Desk, living room…', 'aria-label': 'A name to keep this layout under', maxLength: 60 }), hold = () => { if (!store.write({ named }, win.localStorage)) tellAll('This browser would not keep it.'); shownAs = ''; show(); };
      keepBox.replaceChildren(el('legend', { textContent: 'Kept layouts' }), el('div', { className: 'fd-bar' }, name, button('Keep this one', () => { const n = name.value.trim(); if (!n || n === '__proto__') { name.focus(); return; } named = { ...named, [n]: D.read(now) }; hold(); tellAll(`Kept as ${n}.`); }), ...(names.length ? [choose, button('Use', () => { const l = good(named[choose.value]); if (l) { set({ ...l, games: { ...l.games, ...now.games } }); look(''); } }), button('Delete', () => { const n = choose.value; named = Object.fromEntries(Object.entries(named).filter(([k]) => k !== n)); hold(); })] : [])), el('p', { textContent: 'The layout is kept on this device and used by every Fuse game on this site.' })); }
    if (held) { const f = [...root.querySelectorAll('[data-k]')].find((e) => e.dataset.k === held); if (f) f.focus({ preventScroll: true }); }
  }

  // ---- the room
  const size = () => { const r = view.getBoundingClientRect(); return [r.width, r.height]; }, lensNow = () => lens(cam, ...size()), hands = () => handles(picked(), sel === YOU ? 'move' : mode, lensNow()), floorAt = () => Math.min(-0.75, Math.min(...now.displays.flatMap((d) => cornersOf({ ...d, at: d.centre }).map((p) => p[1]))) - 0.02);
  function draw() { if (!frame && !dead) frame = requestAnimationFrame(paint); }
  function paint() {
    frame = 0; const [w, h] = size(); if (!w || !h) return; if (!cam) { look(''); return; } const r = Math.min(3, win.devicePixelRatio || 1), c = view.getContext('2d'); if (view.width !== Math.round(w * r) || view.height !== Math.round(h * r)) { view.width = Math.round(w * r); view.height = Math.round(h * r); } c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
    const css = getComputedStyle(root), of = (n, or) => css.getPropertyValue(n).trim() || or, line = of('--l', '#39464c'), ink = of('--t', '#eaf1f1'), p = of('--p', '#7ef0c8'), L = lensNow(), seg = (a, b) => { const s = outline(L, [a, b]); if (s.length > 1) { c.moveTo(s[0][0], s[0][1]); c.lineTo(s[1][0], s[1][1]); } }, floor = floorAt();
    c.strokeStyle = line; c.lineWidth = 1; c.globalAlpha = .8; c.beginPath(); for (let i = -6; i <= 6; i++) { seg([i / 2, floor, -2], [i / 2, floor, 4]); seg([-3, floor, 1 + i / 2], [3, floor, 1 + i / 2]); } c.stroke(); c.globalAlpha = 1;
    const cast = jobs && D.cast(jobs, now, now.games[game] || {}), order = now.displays.map((d) => ({ ...d, at: d.centre })).sort((a, b) => ahead(L, b.at) - ahead(L, a.at)); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const d of order) {
      const f = facing(d), pts = outline(L, cornersOf(d, f)); if (pts.length < 3) continue; const face = dot(f.normal, sub(L.pos, d.at)) > 0, on = d.id === sel; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = face ? '#1d2a33' : '#0c1013'; c.globalAlpha = .93; c.fill(); c.globalAlpha = 1;
      if (gridded && face) { c.save(); c.clip(); for (const heavy of [false, true]) { c.beginPath(); for (const [ax, ay, bx, by, big] of gridOn(d, now)) if (big === heavy) seg(spotOn(d, f, ax, ay), spotOn(d, f, bx, by)); c.strokeStyle = heavy ? '#ffd166' : 'rgba(140,200,255,.45)'; c.lineWidth = heavy ? 1.6 : .8; c.stroke(); } c.restore(); c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }
      c.strokeStyle = on ? p : ink; c.lineWidth = on ? 3 : 1.4; c.stroke(); const m = see(L, d.at); if (m && face) { const wide = Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0])), role = cast && cast.displays[d.id] && jobs.find((q) => q.id === cast.displays[d.id]); if (wide > 46) { c.fillStyle = '#eaf1f1'; c.font = '600 13px system-ui,sans-serif'; c.fillText(d.name, m[0], m[1] - (role ? 8 : 0), wide * .9); if (role) { c.font = '12px system-ui,sans-serif'; c.fillText(role.name, m[0], m[1] + 9, wide * .9); } } }
    }
    const e = see(L, now.eye); if (e) { c.strokeStyle = p; c.globalAlpha = .35; c.lineWidth = 1; c.beginPath(); const t = one(); if (t) for (const q of cornersOf({ ...t, at: t.centre })) seg(now.eye, q); c.stroke(); c.globalAlpha = 1; c.fillStyle = sel === YOU ? p : ink; c.beginPath(); c.ellipse(e[0], e[1], 13, 8, 0, 0, 7); c.fill(); c.fillStyle = '#0b0e10'; c.beginPath(); c.arc(e[0], e[1], 4, 0, 7); c.fill(); c.fillStyle = ink; c.font = '12px system-ui,sans-serif'; c.fillText('You', e[0], e[1] + 20); }
    paintHandles(c, hands(), drag && drag.d ? drag.d.handle.key : hot, ink);
  }
  const fingers = new Map(), spot = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function letGo() { if (drag && drag.moved) { const was = drag.was; drag = null; past.push(was); if (keep) save(); show(); onChange(D.read(now)); } else drag = null; }
  view.addEventListener('contextmenu', (e) => e.preventDefault());
  view.addEventListener('pointerdown', (e) => {
    if (e.button > 2) return; view.focus({ preventScroll: true }); try { view.setPointerCapture(e.pointerId); } catch { /* not a real pointer */ } const [x, y] = spot(e); fingers.set(e.pointerId, [x, y]); if (fingers.size > 1) { letGo(); return; } if (e.button || e.shiftKey) { drag = { pan: true }; return; }
    const L = lensNow(), h = grab(hands(), x, y, e.pointerType === 'touch' ? 34 : 18), d = h && take(picked(), h, L, x, y); drag = d ? { d, was: JSON.stringify(now), moved: false } : { press: [x, y] }; draw();
  });
  view.addEventListener('pointermove', (e) => {
    const [x, y] = spot(e), p = fingers.get(e.pointerId); if (!p) { const h = grab(hands(), x, y, 18), k = h ? h.key : null; if (k !== hot) { hot = k; view.style.cursor = k ? 'pointer' : ''; draw(); } return; }
    if (fingers.size === 2) { const o = [...fingers].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(x - o[0], y - o[1]); cam = zoom(pan(cam, ...size(), (x - p[0]) / 2, (y - p[1]) / 2), a / Math.max(1, b)); fingers.set(e.pointerId, [x, y]); draw(); return; }
    fingers.set(e.pointerId, [x, y]); if (!drag) return; if (drag.pan) { cam = pan(cam, ...size(), x - p[0], y - p[1]); draw(); return; } if (drag.d) { const near = things().filter((t) => t.id !== sel && t.id !== YOU), c = pull(drag.d, lensNow(), x, y, snap !== e.ctrlKey ? { near, floor: floorAt() } : false); if (c) { try { put(c, { quiet: true }); drag.moved = true; } catch { /* as far as it goes */ } } return; }
    if (drag.press && Math.hypot(x - drag.press[0], y - drag.press[1]) > 4) drag = { orbit: true }; if (drag.orbit) { cam = orbit(cam, x - p[0], y - p[1]); draw(); }
  });
  const up = (e) => { if (!fingers.delete(e.pointerId)) return; if (drag && drag.press && e.type === 'pointerup') { const id = under(things(), lensNow(), ...drag.press); drag = null; if (id) pick(id); return; } letGo(); draw(); }; view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('wheel', (e) => { e.preventDefault(); cam = zoom(cam, Math.exp(Math.max(-60, Math.min(60, e.deltaMode ? e.deltaY * 20 : e.deltaY)) * .003)); draw(); }, { passive: false });
  view.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) { if (e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); undo(); } return; } if (e.altKey) return; const m = { w: 'move', e: 'turn', r: 'size' }[e.key.toLowerCase()], by = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], PageUp: [0, 0, 1], PageDown: [0, 0, -1] }[e.key]; if (!m && !by) return; e.preventDefault(); e.stopPropagation(); if (m) { setMode(m); return; }
    const t = picked(), fine = e.shiftKey ? .1 : 1; try { if (mode === 'move' || sel === YOU) put({ at: t.at.map((v, i) => v + by[i] * STEP * fine) }); else if (mode === 'turn') put({ yaw: wrap(t.yaw + by[0] * STEP_DEG * fine), pitch: wrap(t.pitch + by[1] * STEP_DEG * fine), roll: wrap(t.roll + by[2] * STEP_DEG * fine) }); else { const k = 1 + (by[0] + by[1] + by[2]) * .01 * fine; put({ width: t.width * k, height: t.height * k }); } } catch { /* as far as it goes */ }
  });

  // ---- the grid on the real screens
  function checkGrid() {
    if (check) return; const canvas = el('canvas'), which = el('select', { 'aria-label': 'Screen' }), inches = el('input', { type: 'number', step: '0.1', min: 3, 'aria-label': 'Diagonal in inches', style: 'width:6em' }), more = button('Next screen', () => check.openNext()), bar = el('div', { className: 'fd-bar', style: 'position:absolute;left:12px;right:12px;bottom:12px' }), over = el('div', { className: 'fuse-displays fuse-displays-check', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Check with the grid', tabIndex: -1 }, canvas, bar), at = document.fullscreenElement && document.fullscreenElement !== document.documentElement ? document.fullscreenElement : document.body, dialog = root.closest('dialog');
    const redraw = () => { if (!check) return; const r = win.devicePixelRatio || 1, w = Math.round(over.clientWidth * r), h = Math.round(over.clientHeight * r); if (w && h) { canvas.width = w; canvas.height = h; } const q = now.displays.find((d) => d.id === which.value) || now.displays[0]; if (document.activeElement !== inches) inches.value = tidy(Math.hypot(q.width, q.height) / INCH, 2); check.drawGrid(canvas, now.main); check.frame(); more.hidden = !check.waiting; };
    const end = () => { if (!check) return; const c = check; check = null; c.close(); win.removeEventListener('resize', redraw); if (document.fullscreenElement === over) document.exitFullscreen().catch(() => { }); over.remove(); show(); };
    bar.append(which, inches, el('span', { textContent: 'inches' }), more, button('Done', end, { className: 'fd-main' }), el('span', { textContent: 'The lines should run straight on from one screen to the next, seen from where you sit.' })); for (const d of now.displays) which.append(el('option', { value: d.id, textContent: d.name })); which.onchange = redraw;
    const sized = () => { const v = Number(inches.value), q = now.displays.find((d) => d.id === which.value); if (!(v >= 3 && v <= 400) || !q) return; const k = v * INCH / Math.hypot(q.width, q.height); set({ ...now, displays: now.displays.map((d) => d === q ? { ...d, width: d.width * k, height: d.height * k, measured: true } : d) }); redraw(); }; inches.oninput = sized; over.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); end(); } });
    (dialog || at).append(over); over.focus(); check = stage({ layout: D.use(now), title: 'Check with the grid', page, fill: over, onChange: redraw, win }); check.grid(true); win.addEventListener('resize', redraw); redraw(); check.start().then(redraw); endCheck = end;
  }

  const watch = 'ResizeObserver' in win ? new win.ResizeObserver(draw) : null; if (watch) watch.observe(view); show(); requestAnimationFrame(() => { if (!dead && !cam) look(''); });
  return {
    root, get layout() { return D.read(now); }, set layout(l) { set(l); look(''); }, get chosen() { return sel; }, set chosen(id) { pick(id); }, get mode() { return mode; }, set mode(m) { setMode(m); }, undo, find, look, check: checkGrid,
    // where a handle or a screen shows, in the page's own pixels, for a test or a tour
    where(key) { const r = view.getBoundingClientRect(), h = hands().find((q) => q.key === key), t = things().find((q) => q.id === key), p = h ? (h.kind === 'turn' ? h.line[6] : h.line[1]) : t && see(lensNow(), t.at); return p ? [r.left + p[0], r.top + p[1]] : null; },
    close() { if (dead) return; if (endCheck) endCheck(); dead = true; cancelAnimationFrame(frame); if (watch) watch.disconnect(); root.remove(); }
  };
}

const FuseKit = { gizmo, monitors, store, grid, stage, editor };
if (typeof module !== 'undefined' && module.exports) module.exports = FuseKit; else root.FuseKit = FuseKit;
})(typeof globalThis !== 'undefined' ? globalThis : this);
