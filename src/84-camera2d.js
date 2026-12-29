// ---- a camera for flat games. It faces the x and y plane, follows something, stays inside a level, shakes, and can keep every dot of the art on whole dots of the screen.
// It only makes an ordinary camera for engine.setCamera(), so it goes with 3D scenes too: give it a fovY and near things slide past far ones by themselves. engine may be left out: then step() just gives the camera back.
FuseEngine.camera2d = (engine, opt = {}) => {
  const size = opt.size || (() => engine ? [engine.canvas.width || 1, engine.canvas.height || 1] : [1280, 720]), good = (v, what) => { if (!(v > 0 && v < 1e9)) throw unsure(`${what} must be above 0.`); return v; };
  const me = {
    position: [0, 0], height: 10, pixelsPerUnit: 16, pixelPerfect: false, lowRes: false, zoom: 1, deadZone: [0, 0], smooth: .12, lead: [0, 0], bounds: null, fovY: null, pitch: 0, yaw: 0, distance: 10, target: null, fit: null, rooms: null, slide: .5, room: -1, sliding: false,
    set(d) {
      for (const k of ['height', 'pixelsPerUnit', 'zoom', 'distance']) if (d[k] !== undefined) me[k] = good(d[k], k); if (d.position) me.position = [...numbers(d.position, 'position', 2, 1)]; if (d.pixelPerfect !== undefined) me.pixelPerfect = !!d.pixelPerfect; if (d.lowRes !== undefined) me.lowRes = !!d.lowRes; if (d.deadZone !== undefined) me.deadZone = typeof d.deadZone === 'number' ? [d.deadZone, d.deadZone] : [...numbers(d.deadZone, 'deadZone', 2, 1)]; if (d.lead !== undefined) me.lead = [...numbers(d.lead, 'lead', 2, 1)]; if (d.smooth !== undefined) { if (!(d.smooth >= 0)) throw unsure('smooth is in seconds, 0 or more.'); me.smooth = d.smooth; }
      if (d.bounds !== undefined) { const b = d.bounds && [...numbers(d.bounds, 'bounds', 4, 1)]; if (b && !(b[2] >= b[0] && b[3] >= b[1])) throw unsure('bounds is [left, bottom, right, top].'); me.bounds = b || null; } for (const k of ['pitch', 'yaw']) if (d[k] !== undefined) me[k] = d[k]; if (d.fovY !== undefined) { if (d.fovY != null && !(d.fovY > 0 && d.fovY < 3)) throw unsure('fovY is an angle in radians.'); me.fovY = d.fovY; }
      if (d.fit !== undefined) { const f = d.fit === true ? {} : d.fit, q = f && { margin: f.margin ?? 2, most: f.most ?? Infinity }; if (q && !(q.margin >= 0 && q.most > 0)) throw unsure('fit is { margin, most }: how much to keep round them, and the most height to show.'); me.fit = q || null; if (!q) tall = null; }
      if (d.slide !== undefined) { if (!(d.slide >= 0)) throw unsure('slide is in seconds, 0 or more.'); me.slide = d.slide; } if (d.rooms !== undefined) { me.rooms = d.rooms ? Array.from(d.rooms, r => { const b = [...numbers(r, 'Each of rooms', 4, 1)]; if (!(b[2] > b[0] && b[3] > b[1])) throw unsure('Each of rooms is [left, bottom, right, top].'); return b; }) : null; me.room = -1; me.sliding = false; going = null; }
      if (d.follow !== undefined) me.target = d.follow; return me;
    },
    // what: a function that gives [x, y], the id of a sprite, a list of either to follow them all, or null to stand still. now: go there at once
    follow(what, now = false) { me.target = what; if (now) { tall = null; me.room = -1; going = null; me.sliding = false; const p = aim(); if (p) { me.position = [p[0] + me.lead[0], p[1] + me.lead[1]]; pace = [0, 0]; } } return me; },
    // a knock that dies away. strength is how far it may move, in units
    shake(strength = .3, seconds = .35) { if (!(strength >= 0 && seconds > 0)) throw unsure('shake() takes how far, and for how many seconds.'); if (strength >= power()) quake = { strength, seconds, t: 0 }; return me; },
    // dots of the screen to one unit
    get scale() { const [, h] = size(); return me.exact ? me.pixelsPerUnit * me.dots : h / (high() / me.zoom); },
    get exact() { return (me.pixelPerfect || me.lowRes) && !me.fovY && !me.pitch && !me.yaw; },
    // screen dots to each dot of the art: as many whole ones as will still show the height asked for
    get dots() { const [, h] = size(), n = h * me.zoom / (high() * me.pixelsPerUnit) + 1e-6, d = Math.max(1, Math.floor(n)); return tall !== null && was && d > was && n - .15 < was + 1 ? was : d; }, // while it fits people in, it is slow to come closer, so that it never flickers between two sizes
    // what can be seen, [left, bottom, right, top], where z is 0
    get view() { const [w, h] = size(), s = me.scale, [x, y] = shown, [a, b] = across(); return [x - a / 2, y - b / 2, x - a / 2 + w / s, y - b / 2 + h / s]; },
    // Follows, for some seconds, and hands the camera to the engine if it has changed.
    step(seconds = 0) {
      const p = aim(), P = me.position; if (me.fit && p && spread) { const [w, h] = size(), want = clamp(Math.max(spread[1] + 2 * me.fit.margin, (spread[0] + 2 * me.fit.margin) * h / w) * me.zoom, me.height, Math.max(me.height, me.fit.most)); if (me.exact) was = me.dots; tall = tall === null || !me.smooth ? want : tall + (want - tall) * (1 - Math.exp(-2 / me.smooth * seconds)); } else if (!me.fit) tall = null;
      if (me.rooms && p) { const holds = r => r && p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]; if (!holds(me.rooms[me.room])) { const n = me.rooms.findIndex(holds); if (n >= 0) { if (me.room >= 0 && me.slide > 0) going = { from: [...P], t: 0 }; me.room = n; } } }
      if (p && !going) for (const k of [0, 1]) { const off = p[k] + me.lead[k] - P[k], half = me.deadZone[k] / 2, to = P[k] + (Math.abs(off) > half ? off - Math.sign(off) * half : 0); if (!me.smooth) { P[k] = to; continue; } if (!(seconds > 0)) continue; const w = 2 / me.smooth, x = w * seconds, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), d = P[k] - to, t = (pace[k] + w * d) * seconds; pace[k] = (pace[k] - w * t) * e; P[k] = to + (d + t) * e; } // a spring that never overshoots
      const s = me.scale, seen = across(), edge = me.rooms && me.rooms[me.room] || me.bounds, within = (v, k) => { if (!edge) return v; const a = edge[k] + seen[k] / 2, b = edge[2 + k] - seen[k] / 2; return a > b ? (a + b) / 2 : clamp(v, a, b); };
      if (going) { going.t += seconds; const t = Math.min(1, going.t / me.slide), e = t * t * (3 - 2 * t); for (const k of [0, 1]) P[k] = going.from[k] + (within(p ? p[k] + me.lead[k] : P[k], k) - going.from[k]) * e; pace = [0, 0]; if (t >= 1) going = null; } else for (const k of [0, 1]) { const to = within(P[k], k); if (to !== P[k]) { P[k] = to; pace[k] = 0; } } me.sliding = !!going;
      const q = power(), t = quake ? quake.t * 38 : 0; shown = [P[0] + q * Math.sin(t * 1.13 + 1) * Math.cos(t * .37), P[1] + q * Math.sin(t * .97 + 4) * Math.cos(t * .53 + 2)]; if (quake && (quake.t += seconds) >= quake.seconds) quake = null;
      const step = me.exact ? me.lowRes ? me.pixelsPerUnit : s : null; if (step) shown = shown.map((v, k) => { const half = seen[k] * step / 2; return (Math.round(v * step - half) + half) / step; });
      const far = me.fovY ? seen[1] / 2 / Math.tan(me.fovY / 2) : me.distance, c = Math.cos(me.pitch), back = [Math.sin(me.yaw) * c, Math.sin(me.pitch), Math.cos(me.yaw) * c], at = [shown[0], shown[1], 0], cam = { position: at.map((v, k) => v + back[k] * far), target: at, up: [0, 1, 0], ...(me.fovY ? { projection: 'perspective', fovY: me.fovY } : { projection: 'orthographic', orthoHeight: seen[1] }) };
      if (engine) { const cell = me.exact && me.lowRes ? me.dots : 1, S = engine.scene2d; if (S.grid !== step || S.cell !== cell) { if (S.cell !== cell) engine.touch(); S.grid = step; S.cell = cell; S.touch(); } const sign = JSON.stringify(cam); if (sign !== sent) { sent = sign; engine.setCamera(cam); } } return cam;
    },
    // a point on the canvas, in CSS pixels, as [x, y] on the plane at z
    toWorld(x, y, z = 0) { if (!engine) throw unsure('toWorld() needs an engine.'); const { origin: o, direction: d } = engine.unproject(x, y); if (Math.abs(d[2]) < 1e-9) return null; const t = (z - o[2]) / d[2]; return [o[0] + d[0] * t, o[1] + d[1] * t]; }
  };
  // what the picture takes in, in units. At the art's own size it is whole dots of the art, and the last may be cut by the edge of the canvas
  const across = () => { const [w, h] = size(), s = me.scale, d = me.exact && me.lowRes ? me.dots : 0; return d ? [Math.ceil(w / d) / me.pixelsPerUnit, Math.ceil(h / d) / me.pixelsPerUnit] : [w / s, h / s]; };
  let tall = null, was = 0, spread = null, going = null; const high = () => tall ?? me.height; let pace = [0, 0], quake = null, shown = [0, 0], sent = null; const power = () => quake ? quake.strength * (1 - quake.t / quake.seconds) ** 2 : 0;
  // where one of them is, or the middle of them all, and how far apart they are
  const aim = () => { const t = me.target; if (!Array.isArray(t)) { spread = null; return spotOf(t); } const all = t.map(spotOf).filter(Boolean); if (!all.length) return null; const lo = [0, 1].map(k => Math.min(...all.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...all.map(p => p[k]))); spread = [hi[0] - lo[0], hi[1] - lo[1]]; return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]; };
  const spotOf = t => { if (t == null) return null; if (typeof t === 'function') return t(); const it = engine && engine.scene2d.items.get(t); if (!it) return null; const B = engine.under2d(it); return B === null ? null : B ? M.point(B, it.position) : it.position; };
  me.set(opt); shown = [...me.position]; if (me.target != null) me.follow(me.target, true); return me;
};
