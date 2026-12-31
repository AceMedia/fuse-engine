// Fuse Character, part of Fuse Engine 0.10.0. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
(function (root) {
'use strict';
// ---- Fuse Character: how a character in the game physics moves about. Walk, run, step up, jump, vault, mantle, roll, slide, roll out of a fall and swim, and
// jump again in the air, run along a wall, hang from a ledge and go along it.
//   const { physics } = FuseEngine, world = physics.createWorld();
//   physics.addBody(world, { id: 'me', kind: 'character', shape: physics.shapes.capsule(.28, .86), p: [0, .43, 0] });
//   const hero = FuseCharacter.create(physics, world, 'me', { preset: 'parkour' });
//   each step:  hero.step({ x, y, sprint, jump, roll, climb, heading }); physics.step(world);     // then hero.now says which move, and how far through
// The moves and numbers are those of the player in Fuse Quest, but for those last four, which are new here. It needs three things of the physics: bodyOf, raycast and overlaps.
// What it remembers is kept on the body, as plain values, so a snapshot of the world holds it too.

const BODY = .86; // metres: the height the numbers below were made for

// Each move is a switch and its numbers. 'm' marks what grows with the size of the character: lengths, speeds and pulls. Times stay as they are.
const NUMBERS = {
  walk: { speed: [1.56, 'm'], slow: [.585, 'm'], grip: [.0009] }, // slow: at the lightest lean. grip: how much of the difference is left after a second
  run: { speed: [2.652, 'm'] },
  step: { height: [.55, 'm'] }, // what it walks up, and what its feet catch in the air
  jump: { speed: [6.3, 'm'], hold: [.12], carry: [.35], fade: [.1] }, // hold: seconds a held button puts the pull off. carry: the share of its speed it is thrown with; fade: what is left of that after a second
  fall: { pull: [22, 'm'], most: [18, 'm'] },
  vault: { low: [.2, 'm'], high: [1.05, 'm'], deep: [.8, 'm'], tuck: [.55, 'm'], reach: [1.1, 'm'], time: [.82], auto: [true] }, // below tuck it steps over. auto: running at one is enough
  mantle: { low: [.3, 'm'], high: [1.8, 'm'], reach: [1.1, 'm'], time: [1.05] },
  roll: { time: [1.167], height: [.56, 'm'] }, // height: how tall it is meanwhile
  slide: { time: [1.533], height: [.56, 'm'] },
  landRoll: { time: [1.8], drop: [1.6, 'm'], window: [.4], height: [.86, 'm'] }, // drop: from the top of the arc. window: seconds before landing that the press still counts
  swim: { deep: [1.02, 'm'], blend: [.2, 'm'], speed: [.62], wade: [.42] }, // deep: how far under the surface the feet float. speed and wade: shares of the pace on land
  wallRun: { time: [.9], speed: [2.652, 'm'], rise: [.8, 'm'], reach: [.25, 'm'], kick: [3, 'm'] }, // rise: how fast it goes up to begin with, and down at the end. reach: from its side to the wall. kick: away from the wall, when it jumps off
  hang: { grip: [.88, 'm'], catch: [.25, 'm'], reach: [.4, 'm'], time: [1.05] }, // grip: how far the ledge is above its feet. catch: how much higher or lower it still takes hold. time: of pulling itself up
  shimmy: { speed: [.5, 'm'] },
  doubleJump: { speed: [5.5, 'm'], time: [.45] } // time: how long the turn in the air is, for the picture
};
const ALWAYS = ['walk', 'fall'], MOVES = Object.keys(NUMBERS).filter(k => !ALWAYS.includes(k));
const PRESETS = { parkour: { label: 'Parkour', on: MOVES.filter(k => k !== 'doubleJump') }, walk: { label: 'Walk and run', on: ['run', 'step', 'jump', 'swim'] } };
const COMMON = { room: [1.3, 'm'], gap: [.04, 'm'], square: [.85], rest: [.25], look: [.08], turn: [0], water: ['water'], avoid: [null] };
// room: clear height wanted along a vault or mantle. gap: kept from a wall. square: how straight on it has to come. rest and look: seconds after one, and between looks for one. turn: radians a second, 0 for at once.
// water: the layer of triggers that are water. avoid: a layer, or a list of them, that is never climbed.

const refuse = m => Object.assign(Error(m), { name: 'FuseCharacterError' }), copy = v => (Array.isArray(v) ? [...v] : v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = t => t * t * (3 - 2 * t), FULL = Math.PI * 2, round = a => a - FULL * Math.round(a / FULL);

/** Every setting, filled in. from: 'parkour', 'walk', or { preset, height, vault: false | true | { high: 1.2 }, ... }. height: how tall the character is; the numbers are made to fit, before your own are laid over them. */
function settings(from = 'parkour') {
  const own = typeof from === 'string' ? { preset: from } : from || {}, kind = PRESETS[own.preset || 'parkour'], out = {};
  if (!kind) throw refuse(`There is no set of moves called ${own.preset}. Use ${Object.keys(PRESETS).join(' or ')}.`);
  const size = own.height === undefined ? 1 : own.height / BODY; if (!(size > 0 && size < 1e4)) throw refuse('height is how tall the character is, in metres.');
  const fill = (table, given, name) => {
    const r = {};
    for (const [k, [v, m]] of Object.entries(table)) r[k] = m && typeof v === 'number' ? v * size : copy(v);
    for (const [k, v] of Object.entries(given)) {
      if (k === 'on' || !(k in table)) { if (k === 'on') continue; throw refuse(`${name} has no setting called ${k}. It has ${Object.keys(table).join(', ')}.`); }
      if (typeof table[k][0] === 'number' && !(Number.isFinite(v) && v >= 0)) throw refuse(`${name}.${k} should be a number, 0 or more.`);
      r[k] = copy(v);
    }
    return r;
  };
  for (const [name, table] of Object.entries(NUMBERS)) {
    const g = own[name], on = ALWAYS.includes(name) || (typeof g === 'boolean' ? g : g && 'on' in g ? !!g.on : g ? true : kind.on.includes(name));
    out[name] = { on, ...fill(table, g && typeof g === 'object' ? g : {}, name) };
  }
  for (const k of Object.keys(own)) if (!(k in NUMBERS) && !(k in COMMON) && k !== 'preset' && k !== 'height') throw refuse(`There is no move or setting called ${k}. The moves are ${Object.keys(NUMBERS).join(', ')}.`);
  return Object.assign(out, fill(COMMON, Object.fromEntries(Object.keys(COMMON).filter(k => own[k] !== undefined).map(k => [k, own[k]])), 'The character'));
}

// ---- finding a way over or up. Points are where the feet are.

const PARTS = [.3, .7]; // up, over, down
function alongPath(path, t) {
  const i = t < PARTS[0] ? 0 : t < PARTS[1] ? 1 : 2, a = i ? PARTS[i - 1] : 0, b = i < 2 ? PARTS[i] : 1, k = smooth(clamp((t - a) / (b - a), 0, 1));
  return path[i].map((v, j) => v + (path[i + 1][j] - v) * k);
}
const footOf = b => [b.p[0], b.p[1] - b.shape.h - b.shape.r, b.p[2]];

function finder(physics, world, body, set) {
  const { r } = body.shape, still = { ignore: [body.id], layer: body.layer }, tall = Math.max(set.room, 2 * (body.shape.h + r)), pill = { type: 'capsule', r: r * .98, h: Math.max(tall / 2 - r - .005, 0) };
  const down = (x, z, from, to) => physics.raycast(world, [x, from, z], [0, -1, 0], from - to, still);
  const clear = p => !physics.overlaps(world, pill, [p[0], p[1] + tall / 2 + .006, p[2]], still).length;
  /** The height of flat ground under the whole foot, near this height, or null. */
  function flat(p) {
    const near = r * 4 / 7, level = r * 2 / 7, at = down(p[0], p[2], p[1] + near, p[1] - near); if (!at) return null;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, h = down(p[0] + r * Math.cos(a), p[2] + r * Math.sin(a), p[1] + near, p[1] - near); if (!h || Math.abs(h.point[1] - at.point[1]) > level) return null; }
    return at.point[1];
  }
  const avoid = [].concat(set.avoid ?? []);
  const holds = id => { const b = physics.bodyOf(world, id); return !!b && !avoid.includes(b.layer) && (b.kind === 'static' || (b.kind === 'kinematic' && !b.target && ![...b.v, ...b.w].some(Boolean))); };
  /** The nearest edge in front that is within reach: { id, top, entry, side, ends(deep) }, or null. */
  function edge(p, d, low, high, reach) {
    for (let t = r; t <= reach + r; t += r / 4) {
      const hit = down(p[0] + d[0] * t, p[2] + d[2] * t, p[1] + high + .05, p[1] + low); if (!hit) continue;
      const top = hit.point[1], rise = top - p[1]; if (rise < low || rise > high || hit.normal[1] < .95) continue;
      const y = top - .02, face = physics.raycast(world, [p[0], y, p[2]], d, reach + r, still);
      if (!face || face.id !== hit.id || !holds(hit.id) || Math.abs(face.normal[1]) > .3) return null;
      const cos = -(face.normal[0] * d[0] + face.normal[2] * d[2]), pad = (r + set.gap) / cos, entry = face.distance;
      if (cos < set.square || entry < r - .02 || entry > reach) return null; // right up against it is near enough: the way up starts with a small step back
      const m = [p[0] + d[0] * (entry + .04), p[2] + d[2] * (entry + .04)]; // both hands need something to hold
      for (const s of [r + .08, -r - .08]) { const h = down(m[0] + face.normal[2] * s, m[1] - face.normal[0] * s, top + .05, top - .05); if (!h || Math.abs(h.point[1] - top) > .02) return null; }
      const ends = deep => { const from = entry + deep + .02, back = physics.raycast(world, [p[0] + d[0] * from, y, p[2] + d[2] * from], [-d[0], 0, -d[2]], from, still); return back && back.id === hit.id ? from - back.distance : null; };
      return { id: hit.id, top, entry, pad, ends };
    }
    return null;
  }
  const out = (p, d, t, y) => [p[0] + d[0] * t, y, p[2] + d[2] * t];
  function checked(plan) {
    const n = 60; for (let i = 0; i <= n; i++) if (!clear(alongPath(plan.path, i / n))) return null;
    return plan;
  }
  return {
    clear, flat, holds,
    /** The ledge at its hands, when the feet are at p, or null: { id, top, n, back }. d: the way it looks. n: out of the wall. back: how far the feet are from where they hang. */
    grip(p, d, low, high, reach) {
      const e = edge(p, d, low, high, reach); if (!e) return null;
      const face = physics.raycast(world, [p[0], e.top - .02, p[2]], d, reach + r, still), l = Math.hypot(face.normal[0], face.normal[2]);
      return { id: e.id, top: e.top, n: [face.normal[0] / l, face.normal[2] / l], back: (e.entry - e.pad) * -(face.normal[0] * d[0] + face.normal[2] * d[2]) / l };
    },
    pullUp(p, d, top) {
      const pad = r + set.gap, end = out(p, d, 2 * pad + .04, top), lift = top + .1; if (flat(end) === null) return null;
      return checked({ move: 'mantle', how: 'pull-up', time: set.hang.time, path: [p, [p[0], lift, p[2]], [end[0], lift, end[2]], end] });
    },
    /** An upright wall beside it, or null: { id, n, far }. d: which way to look. */
    beside(p, d, far) {
      const c = 2 * (body.shape.h + r), at = y => physics.raycast(world, [p[0], p[1] + y * c, p[2]], [d[0], 0, d[1]], far, still), hit = at(.5), low = hit && at(.15);
      if (!low || Math.abs(hit.normal[1]) > .2 || !holds(hit.id) || !holds(low.id)) return null;
      const l = Math.hypot(hit.normal[0], hit.normal[2]); return { id: hit.id, n: [hit.normal[0] / l, hit.normal[2] / l], far: hit.distance };
    },
    vault(p, d) {
      const { low, high, deep, tuck, reach, time } = set.vault, e = edge(p, d, low, high, reach), exit = e && e.ends(deep); if (!exit || flat(p) === null) return null;
      const end = out(p, d, exit + e.pad + .12, p[1]), y = flat(end); if (y === null) return null; end[1] = y;
      const lift = e.top + .1; return checked({ move: 'vault', how: e.top - p[1] < tuck ? 'step-over' : 'tucked', over: e.id, time, path: [p, out(p, d, e.entry - e.pad, lift), [end[0], lift, end[2]], end] });
    },
    mantle(p, d) {
      const { low, high, reach, time } = set.mantle, e = edge(p, d, low, high, reach); if (!e || flat(p) === null) return null;
      const end = out(p, d, e.entry + e.pad + .04, e.top); if (flat(end) === null) return null;
      const lift = e.top + .1; return checked({ move: 'mantle', how: 'mantle', over: e.id, time, path: [p, out(p, d, Math.min(0, e.entry - e.pad), lift), [end[0], lift, end[2]], end] });
    }
  };
}

/** The water a point is in or over: { surface, floor } or null. Water is a box trigger on the water layer, lying flat. */
function waterAt(physics, world, body, p, layer) {
  for (const b of world.bodies) {
    if (!b.trigger || b.layer !== layer || b.shape.type !== 'box') continue;
    const x = p[0] - b.p[0], z = p[2] - b.p[2], R = b.R, h = b.shape.h, surface = b.p[1] + h[1];
    if (Math.abs(R[0] * x + R[6] * z) > h[0] || Math.abs(R[2] * x + R[8] * z) > h[2] || p[1] > surface + .01 || p[1] < surface - 2 * h[1] - .05) continue;
    const under = physics.raycast(world, [p[0], surface, p[2]], [0, -1, 0], 2 * h[1] + .1, { ignore: [body.id], layer: body.layer });
    return { surface, floor: under ? Math.max(under.point[1], surface - 2 * h[1]) : surface - 2 * h[1] };
  }
  return null;
}

// ---- the character

const fresh = facing => ({ move: 'stand', how: '', time: 0, long: 0, facing, drive: [0, 0], carry: [0, 0], told: null, hold: 0, jumped: false, top: null, stood: -1e9, plan: null, t: 0, back: false, stuck: false, act: null, low: 0, ask: 0, rest: 0, was: {}, water: 0, wall: null, last: null, hang: null, twice: false, landed: null, drop: 0 });
const PRESSED = ['jump', 'roll', 'climb'];

/** Gives a character body its moves. how: as settings() takes it. */
function create(physics, world, id, how = 'parkour') {
  for (const f of ['bodyOf', 'raycast', 'overlaps']) if (typeof physics?.[f] !== 'function') throw refuse('create() takes the physics first: FuseCharacter.create(FuseEngine.physics, world, id).');
  let set = settings(how); const body = () => physics.bodyOf(world, id);
  if (!body()?.character) throw refuse(`There is no character called ${id}.`);
  const state = b => (b.character.moves ||= fresh(b.hold?.q ? 2 * Math.atan2(b.hold.q[1], b.hold.q[3]) : (b.hold?.ry || 0) * Math.PI / 180));
  /** Makes the body shorter or tall again, with the feet where they were. */
  function crouch(b, s, height) {
    const full = s.low || b.shape.h, h = height ? clamp(height / 2 - b.shape.r, 0, full) : full, by = b.shape.h - h;
    s.low = height ? full : 0; b.shape = { ...b.shape, h }; b.p = [b.p[0], b.p[1] - by, b.p[2]]; b.offset = [b.offset[0], b.offset[1] - by, b.offset[2]];
  }
  function canStand(b, s) { const { r } = b.shape, f = footOf(b), h = s.low; return !physics.overlaps(world, { type: 'capsule', r: r * .98, h }, [b.p[0], f[1] + h + r + .01, b.p[2]], { ignore: [id], layer: b.layer }).length; }
  function put(b, foot) { b.character.moves.at = [...foot]; b.p = [foot[0], foot[1] + b.shape.h + b.shape.r, foot[2]]; b.v = [0, 0, 0]; b.gravityScale = 0; Object.assign(b.character, { move: [0, 0, 0], wantsJump: false, grounded: false, ground: null }); }

  function traverse(b, s, dt, cancel) {
    const { clear, flat } = finder(physics, world, b, set), { path, time } = s.plan;
    if (cancel && s.t < PARTS[0] && !s.stuck) s.back = true;
    const here = footOf(b), done = () => { s.plan = null; s.rest = set.rest; s.drive = [0, 0]; s.carry = [0, 0]; s.told = null; s.top = null; };
    if (s.stuck) { // something has shut the way in both directions: wait there, and never jump past it
      if (flat(here) !== null && clear(here)) { put(b, here); s.how = 'back'; return done(); }
      if (!clear(alongPath(path, Math.max(0, s.t - dt / time)))) return put(b, here);
      s.stuck = false;
    }
    let t = clamp(s.t + (s.back ? -dt : dt) / time, 0, 1), next = alongPath(path, t);
    if (!clear(next)) { if (s.back) { s.stuck = true; return put(b, here); } s.back = true; t = Math.max(0, s.t - dt / time); next = alongPath(path, t); if (!clear(next)) { s.stuck = true; return put(b, here); } }
    s.t = t; put(b, next); s.time = t * time;
    if (t === 0 && s.plan.from) { s.hang = s.plan.from; s.how = 'back'; done(); } else if (t === 0 || t === 1) { if (flat(next) === null) { if (t) s.back = true; else s.stuck = true; } else { if (s.back) s.how = 'back'; done(); } }
  }

  /** One step of hanging from a ledge. x and z: the way the player leans, in the world. Gives what it does next: 'fall', 'leap', 'up' or ''. */
  function hanging(b, s, dt, { x, z, up, jump, drop }) {
    const f = finder(physics, world, b, set), { n } = s.hang, d = [-n[0], 0, -n[1]], here = footOf(b), k = Math.min(1, dt * 14), { grip } = set.hang;
    const at = p => { const g = f.grip(p, d, grip - .1, grip + .1, set.hang.reach); return g && Math.hypot(g.n[0] - n[0], g.n[1] - n[1]) < .05 ? g : null; }, away = x * n[0] + z * n[1];
    if (drop || Math.hypot(...here.map((v, i) => v - s.at[i])) > b.shape.r) return 'fall';
    const near = [s.hang.p[0], s.hang.top - grip, s.hang.p[1]], g = at(near); if (!g) return 'fall'; // the ledge has gone
    if (jump && away > .5) return 'leap';
    if (up) { const plan = f.pullUp(near, d, g.top); if (plan) { s.plan = { ...plan, over: g.id, from: { ...s.hang }, facing: s.facing }; return 'up'; } }
    // Along it, as far as both hands have something to hold. Its left is +x when it looks along +z.
    const left = [d[2], -d[0]], lean = x * left[0] + z * left[1]; let how = '';
    if (set.shimmy.on && Math.abs(lean) > .4) {
      const by = Math.sign(lean) * set.shimmy.speed * dt, p = [near[0] + left[0] * by, near[1], near[2] + left[1] * by], next = at(p);
      if (next && Math.abs(next.top - g.top) < .02 && !physics.overlaps(world, { type: 'capsule', r: b.shape.r * .98, h: b.shape.h }, [p[0], p[1] + b.shape.h + b.shape.r + .006, p[2]], { ignore: [id], layer: b.layer }).length) { s.hang = { ...s.hang, p: [p[0], p[2]], id: next.id }; how = by > 0 ? 'left' : 'right'; here[0] += left[0] * by; here[2] += left[1] * by; }
    }
    const want = [s.hang.p[0], s.hang.top - grip, s.hang.p[1]]; put(b, here.map((v, i) => v + (want[i] - v) * k)); return how;
  }

  /** One step, before the physics takes its own. x is right and y is forwards, -1 to 1, as the camera sees it; heading is the camera's turn. walk: a speed to add, in the world. */
  function step(input = {}, dt = 1 / 60) {
    const b = body(); if (!b || !(dt > 0)) return [];
    const s = state(b), c = b.character, was = s.move, { x = 0, y = 0, sprint = false, climb = false, heading = 0, walk = null, face = null } = input, told = [];
    const fresher = {}; for (const k of PRESSED) { fresher[k] = !!input[k] && !s.was[k]; s.was[k] = !!input[k]; } const jumpHeld = !!input.jump;
    const grounded = c.grounded, wishX = x * Math.cos(heading) - y * Math.sin(heading), wishZ = -y * Math.cos(heading) - x * Math.sin(heading), size = Math.hypot(wishX, wishZ), lean = Math.min(1, size), moving = lean > .001;
    const go = (move, how = '', long = 0) => { s.move = move; s.how = how; s.time = 0; s.long = long; };
    s.rest = Math.max(0, s.rest - dt); s.ask = Math.max(0, s.ask - dt); s.time += dt;
    const g = -world.gravity[1], pull = g > 0 ? set.fall.pull / g : 0;

    if (s.plan && Math.hypot(...footOf(b).map((v, i) => v - s.at[i])) > b.shape.r) { told.push({ type: 'end', move: s.plan.move, how: 'moved', done: false }); s.plan = null; s.drive = [0, 0]; s.told = null; go('stand'); } // the game has put it somewhere else
    if (s.plan) { const p = s.plan; traverse(b, s, dt, !!input.cancel || fresher.roll); if (!s.plan) { told.push({ type: 'end', move: p.move, how: s.how, done: s.how !== 'back' }); go('stand'); } finish(); return told; }

    // what became of the last step: a wall, a push or a knock changes the speed it had
    if (s.told) { const k = [b.v[0] - s.told[0], b.v[2] - s.told[1]]; if (Math.hypot(...k) > 1e-6) { s.drive = [s.drive[0] + k[0], s.drive[1] + k[1]]; s.carry = [0, 0]; } } else if (!s.top) s.drive = [b.v[0], b.v[2]];
    let foot = footOf(b); const { r } = b.shape;

    // hanging from a ledge
    const drops = (n, kick) => { s.hang = s.wall = s.told = null; s.rest = set.rest; s.top = foot[1]; s.jumped = !!kick; s.drive = [0, 0]; s.carry = kick ? n.map(v => v * kick) : [0, 0]; if (kick) b.v[1] = set.jump.speed; };
    if (s.hang) {
      const kind = s.move, does = hanging(b, s, dt, { x: wishX, z: wishZ, up: fresher.jump || fresher.climb, jump: fresher.jump, drop: fresher.roll || !!input.cancel || !set.hang.on }), { n } = s.hang;
      if (kind === 'shimmy' && does !== 'left' && does !== 'right') told.push({ type: 'end', move: 'shimmy', how: s.how, done: true });
      if (does === 'fall' || does === 'leap') { foot = footOf(b); drops(n, does === 'leap' ? set.wallRun.kick : 0); told.push({ type: 'end', move: 'hang', how: does, done: true }); go('fall'); }
      else if (does === 'up') { s.hang = null; s.t = 0; s.back = s.stuck = false; told.push({ type: 'end', move: 'hang', how: 'up', done: true }, { type: 'start', move: 'mantle', how: 'pull-up', over: s.plan.over }); go('mantle', 'pull-up', set.hang.time); traverse(b, s, dt, false); finish(); return told; }
      else { if (does && (kind !== 'shimmy' || s.how !== does)) { go('shimmy', does); told.push({ type: 'start', move: 'shimmy', how: does }); } else if (!does && kind !== 'hang') go('hang'); finish(); return told; }
    }

    // water
    const wet = set.swim.on ? waterAt(physics, world, b, foot, set.water) : null, depth = wet ? wet.surface - wet.floor : 0;
    s.water = wet ? smooth(clamp((depth - set.swim.deep) / Math.max(set.swim.blend, 1e-6), 0, 1)) : 0;
    const float = s.water > .001 ? wet.floor + (wet.surface - set.swim.deep - wet.floor) * s.water : null, swimming = float !== null && (b.v[1] <= 1e-6 || s.move === 'swim') && foot[1] <= float + .02;
    const planted = grounded || swimming;

    if (planted) { s.last = null; if (s.landed !== null) s.landed += dt; }
    if (grounded && c.normal[1] > .95) s.stood = foot[1]; // on the way off an edge a round foot dips before it leaves
    // landing
    if (planted && s.top !== null) {
      const drop = s.top - foot[1]; if (s.jumped || drop > b.shape.r * .2) told.push({ type: 'land', drop, speed: s.fell || 0 }); if (s.jumped) told.push({ type: 'end', move: 'jump', how: '', done: true }); if (s.twice) told.push({ type: 'end', move: 'doubleJump', how: '', done: true }); s.landed = 0; s.drop = drop; s.twice = false;
      if (s.wall) { told.push({ type: 'end', move: 'wallRun', how: s.wall.how, done: true }); s.wall = null; }
      if (s.ask > 0 && set.landRoll.on && drop >= set.landRoll.drop && !swimming) { s.act = { move: 'landRoll', left: set.landRoll.time }; crouch(b, s, set.landRoll.height); go('landRoll', '', set.landRoll.time); told.push({ type: 'start', move: 'landRoll', how: '' }); }
      s.top = null; s.ask = 0; s.jumped = false; s.hold = 0; s.carry = [0, 0]; foot = footOf(b);
    }
    // rolls and slides
    const running = sprint && moving && set.run.on;
    if (fresher.roll) {
      if (!planted) s.ask = set.landRoll.window;
      else if (!s.act && !swimming) { const move = running && set.slide.on ? 'slide' : 'roll'; if (set[move].on) { s.act = { move, left: set[move].time }; crouch(b, s, set[move].height); go(move, '', set[move].time); told.push({ type: 'start', move, how: '' }); } }
    }
    if (s.act) { s.act.left -= dt; if ((s.act.left <= 0 || !planted || swimming) && canStand(b, s)) { told.push({ type: 'end', move: s.act.move, how: '', done: true }); s.act = null; crouch(b, s, 0); go('stand'); } }
    foot = footOf(b);

    // up or over
    const held = climb || (sprint && moving && set.vault.auto);
    if (held && planted && !swimming && !jumpHeld && !s.act && !s.rest && (moving || climb) && (set.vault.on || set.mantle.on)) {
      s.rest = set.look; const d = moving ? [wishX / size, 0, wishZ / size] : [Math.sin(s.facing), 0, Math.cos(s.facing)], find = finder(physics, world, b, set);
      const plan = (set.vault.on && find.vault(foot, d)) || (climb && set.mantle.on && find.mantle(foot, d)) || null;
      if (plan) { s.plan = { ...plan, facing: Math.atan2(d[0], d[2]) }; s.t = 0; s.back = s.stuck = false; s.facing = s.plan.facing; go(plan.move, plan.how, plan.time); told.push({ type: 'start', move: plan.move, how: plan.how, over: plan.over }); traverse(b, s, dt, false); finish(); return told; }
    }

    // In the air: a ledge to hold, or a wall to run along
    if (!planted && !s.act && !c.grounded) {
      if (set.hang.on && !s.rest && !s.wall && b.v[1] <= 0) {
        const d = moving ? [wishX / size, 0, wishZ / size] : [Math.sin(s.facing), 0, Math.cos(s.facing)], { grip, catch: by, reach } = set.hang, g = finder(physics, world, b, set).grip(foot, d, grip - by, grip + by, reach);
        if (g) {
          const p = [foot[0] - g.n[0] * g.back, foot[2] - g.n[1] * g.back]; s.at = [...foot]; s.hang = { id: g.id, n: g.n, top: g.top, p }; s.facing = Math.atan2(-g.n[0], -g.n[1]);
          if (s.jumped) told.push({ type: 'end', move: 'jump', how: '', done: true }); if (s.twice) told.push({ type: 'end', move: 'doubleJump', how: '', done: true });
          s.drive = [0, 0]; s.carry = [0, 0]; s.told = s.top = s.last = null; s.jumped = s.twice = false; s.hold = 0; s.ask = 0; put(b, foot); go('hang'); told.push({ type: 'start', move: 'hang', how: '', over: g.id }); finish(); return told;
        }
      }
      if (set.wallRun.on && (s.wall || (running && !s.rest && b.v[1] <= set.wallRun.rise && b.v[1] > -set.jump.speed / 2))) {
        const { time, speed, rise, reach, kick } = set.wallRun, f = finder(physics, world, b, set), d = moving ? [wishX / size, wishZ / size] : [0, 0]; let w = null;
        if (s.wall) w = f.beside(foot, s.wall.n.map(v => -v), r + reach + .1);
        else for (const side of [1, -1]) { const q = f.beside(foot, [d[1] * side, -d[0] * side], (r + reach) * 1.2); if (q && (!s.last || q.n[0] * s.last[0] + q.n[1] * s.last[1] < .5)) { w = q; break; } }
        const into = w ? d[0] * w.n[0] + d[1] * w.n[1] : 0, along = w ? [d[0] - w.n[0] * into, d[1] - w.n[1] * into] : [0, 0], l = Math.hypot(...along);
        const off = s.wall && fresher.jump, over = s.wall && (!w || !running || l < .5 || s.wall.time >= time || w.n[0] * s.wall.n[0] + w.n[1] * s.wall.n[1] < .95 || (s.wall.time > .1 && Math.hypot(...s.drive) < speed * .3));
        if (off || over) {
          const { n, how } = s.wall; told.push({ type: 'end', move: 'wallRun', how, done: true }); s.last = n; s.wall = null; s.rest = .1;
          if (off) { b.v[1] = set.jump.speed * .85; s.jumped = true; s.carry = n.map(v => v * kick); s.told = null; fresher.jump = false; go('jump'); }
        } else if (w && l >= .5) {
          const t = along.map(v => v / l), how = w.n[0] * t[1] - w.n[1] * t[0] < 0 ? 'left' : 'right'; // the wall is on its left when the way out of it is to the right
          if (!s.wall) { s.wall = { n: w.n, how, time: 0 }; go('wallRun', how, time); told.push({ type: 'start', move: 'wallRun', how, over: w.id }); }
          s.wall.time += dt; s.wall.n = w.n; const gap = clamp((w.far - r - set.gap) / dt, -speed, speed) * .3;
          s.drive = t.map(v => v * speed); s.carry = [0, 0]; const v = [s.drive[0] - w.n[0] * gap, s.drive[1] - w.n[1] * gap];
          b.gravityScale = 0; b.v[0] = v[0]; b.v[2] = v[1]; b.v[1] = rise * (1 - 2 * Math.min(1, s.wall.time / time)); c.move = [v[0], 0, v[1]]; c.wantsJump = false; s.told = v; s.fell = -b.v[1]; s.hold = 0; s.top = Math.max(s.top ?? foot[1], foot[1]); s.facing = Math.atan2(t[0], t[1]);
          finish(); return told;
        }
      }
    }

    // along the ground, and steering in the air
    let pace = running ? set.run.speed : set.walk.slow + lean * (set.walk.speed - set.walk.slow);
    if (s.act && s.act.left <= 0) pace = Math.min(pace, set.walk.slow); // no room to stand up yet: it creeps
    if (planted && wet) pace *= set.swim.wade + (set.swim.speed - set.swim.wade) * s.water;
    const want = moving ? [wishX / size * pace, wishZ / size * pace] : [0, 0]; if (walk) { want[0] += walk[0]; want[1] += walk[walk.length > 2 ? 2 : 1]; }
    const k = 1 - Math.pow(set.walk.grip, dt); s.drive = s.drive.map((v, i) => { const n = v + (want[i] - v) * k; return Math.abs(n) < 6e-4 && !want[i] ? 0 : n; });

    // up and down
    b.gravityScale = pull;
    if (fresher.jump && planted && set.jump.on && !s.act) {
      b.v[1] = set.jump.speed; s.jumped = true; s.hold = set.jump.hold; s.top = foot[1]; s.carry = Math.hypot(...s.drive) > .02 ? s.drive.map(v => v * set.jump.carry) : [0, 0]; c.grounded = false; c.ground = null;
      go('jump'); told.push({ type: 'start', move: 'jump', how: '' });
    } else if (fresher.jump && !planted && !c.grounded && !s.act && set.doubleJump.on && !s.twice) {
      b.v[1] = set.doubleJump.speed; s.twice = true; s.hold = 0; s.top = Math.max(s.top ?? foot[1], foot[1]); go('doubleJump', '', set.doubleJump.time); told.push({ type: 'start', move: 'doubleJump', how: '' });
    } else if (swimming) { c.grounded = false; b.gravityScale = 0; b.v[1] = clamp((float - foot[1]) / dt, -set.jump.speed / 3, set.jump.speed / 3); if (b.v[1] < 0) b.v[1] = Math.max(b.v[1], (float - foot[1]) / dt); }
    const flying = !c.grounded && !swimming || (s.jumped && b.v[1] > 0);
    let hung = 0;
    if (flying) {
      if (s.top === null) s.top = s.stood - foot[1] < r ? s.stood : foot[1]; s.top = Math.max(s.top, foot[1]);
      if (!jumpHeld || b.v[1] <= 0) s.hold = 0;
      if (s.hold > 0) { hung = Math.min(dt, s.hold); s.hold -= hung; if (s.hold < 1e-9) s.hold = 0; b.gravityScale = pull * (1 - hung / dt); }
      b.v[1] = Math.max(b.v[1], -set.fall.most); s.fell = -b.v[1];
      const f = Math.pow(set.jump.fade, dt - hung); s.carry = s.carry.map(v => v * f);
    }
    const v = [s.drive[0] + s.carry[0], s.drive[1] + s.carry[1]], fast = Math.hypot(...v);
    // Feet that meet a low edge in the air, or from the water, are on it.
    if ((flying && b.v[1] <= 0 || swimming) && set.step.on && fast > .05) {
      const a = [v[0] / fast * (r + .06), v[1] / fast * (r + .06)], hit = physics.raycast(world, [b.p[0] + a[0], foot[1] + set.step.height + .02, b.p[2] + a[1]], [0, -1, 0], set.step.height, { ignore: [id], layer: b.layer });
      if (hit && hit.normal[1] > .7) { const up = hit.point[1] + .002, at = [b.p[0] + v[0] / fast * .02, up + b.shape.h + r, b.p[2] + v[1] / fast * .02]; if (!physics.overlaps(world, { type: 'capsule', r: r * .98, h: b.shape.h }, at, { ignore: [id], layer: b.layer }).length) { b.p = at; b.v[1] = 0; } }
    }
    c.stepHeight = set.step.on ? set.step.height : 0; c.wantsJump = false; c.move = [v[0], 0, v[1]]; b.v[0] = v[0]; b.v[2] = v[1]; s.told = v;

    // which way it looks, and what to call this
    const to = face ?? (moving ? Math.atan2(wishX, wishZ) : null); if (to !== null) { const off = round(to - s.facing), most = set.turn * dt; s.facing = round(s.facing + (set.turn && face === null ? clamp(off, -most, most) : off)); }
    if (!s.act) { const now = swimming ? 'swim' : flying ? s.move === 'doubleJump' && s.time < s.long ? 'doubleJump' : (s.jumped && b.v[1] > 0 ? 'jump' : 'fall') : !moving && fast < .1 * set.walk.speed ? 'stand' : running ? 'run' : 'walk'; const how = planted && !swimming && depth > set.swim.deep * .15 ? 'wade' : ''; if (now !== s.move) go(now, how); s.how = how; }
    finish(); if (was !== s.move && s.move === 'swim') told.push({ type: 'start', move: 'swim', how: '' }); if (was === 'swim' && s.move !== 'swim') told.push({ type: 'end', move: 'swim', how: '', done: true });
    return told;
  }
  function finish() { const b = body(); if (physics.face) physics.face(world, id, state(b).facing); }

  return {
    id, step,
    get settings() { return set; },
    /** Changes some settings and keeps the rest: { vault: { high: 1.2 }, slide: false }. */
    change(more) { const next = { preset: 'parkour', ...structuredClone(set) }; for (const [k, v] of Object.entries(more)) next[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...next[k], ...v } : typeof v === 'boolean' && next[k] && typeof next[k] === 'object' ? { ...next[k], on: v } : v; set = settings(next); return set; },
    /** What it is doing: { move, how, time, long, progress, facing, grounded, speed, rise, swim, landed, drop }. landed: seconds since it last came down, and drop how far that was. progress is 0 to 1 for the moves that end by themselves, or null. */
    get now() {
      const b = body(); if (!b) return null; const s = state(b);
      return { move: s.move, how: s.how, time: s.time, long: s.long, progress: s.plan ? s.t : s.long ? clamp(s.time / s.long, 0, 1) : null, back: s.back && !!s.plan, waiting: s.stuck && !!s.plan, facing: s.facing, grounded: b.character.grounded, speed: Math.hypot(b.v[0], b.v[2]), rise: b.v[1], swim: s.move === 'swim' ? s.water : 0, landed: s.landed, drop: s.drop };
    },
    /** Turns it to look a way at once, in radians, 0 being +Z. */
    face(angle) { const b = body(); if (b) { state(b).facing = round(angle); finish(); } },
    /** Which way it would go from here, without going: 'vault', 'mantle' or null. For a prompt on the screen. */
    ahead(angle = null) { const b = body(); if (!b || !b.character.grounded) return null; const s = state(b), a = angle ?? s.facing, d = [Math.sin(a), 0, Math.cos(a)], f = finder(physics, world, b, set), p = footOf(b); return set.vault.on && f.vault(p, d) ? 'vault' : set.mantle.on && f.mantle(p, d) ? 'mantle' : null; },
    /** Forgets what it was doing, for when it has been put somewhere else. */
    reset() { const b = body(); if (!b) return; const s = state(b), { facing } = s; if (s.low) crouch(b, s, 0); b.character.moves = fresh(facing); }
  };
}

// ---- keys, a gamepad and fingers, as step() takes them

const KEYS = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'jump', KeyC: 'roll', KeyR: 'climb' };
const PAD = { jump: 0, roll: 1, climb: 5, sprint: 10 };
/**
 * Listens to an element. read() gives { x, y, sprint, jump, roll, climb }. A stick runs when it is pushed past `lean`. touch: true draws a stick and buttons
 * over the element for fingers. press(name, on) and stick(x, y) let buttons of your own, or a test, do the same.
 */
function controls(el, { keys = KEYS, pad = true, dead = .15, lean = .85, touch = false } = {}) {
  const held = new Set, taps = new Set, pressed = {}, off = []; let finger = [0, 0], box = null;
  const add = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); }, let_go = () => { held.clear(); taps.clear(); finger = [0, 0]; for (const k in pressed) delete pressed[k]; };
  add(el, 'keydown', e => { const k = keys[e.code]; if (!k || e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault(); if (!e.repeat) taps.add(k); held.add(e.code); });
  add(el, 'keyup', e => held.delete(e.code)); add(el, 'blur', let_go);
  const me = {
    press(name, on) { if (on) taps.add(name); pressed[name] = !!on; }, stick(x, y) { finger = [x, y]; },
    read() {
      const on = k => pressed[k] || taps.has(k) || [...held].some(c => keys[c] === k), dir = (a, b) => (on(a) ? 1 : 0) - (on(b) ? 1 : 0), out = { x: dir('right', 'left'), y: dir('up', 'down') }; for (const k of ['sprint', 'jump', 'roll', 'climb']) out[k] = !!on(k);
      const stick = (x, y) => { const l = Math.hypot(x, y); if (l <= dead) return; const k = Math.min(1, (l - dead) / (1 - dead)) / l; out.x = clamp(out.x + x * k, -1, 1); out.y = clamp(out.y + y * k, -1, 1); if (l >= lean) out.sprint = true; }; stick(...finger);
      const g = pad && typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()].find(p => p && p.connected !== false) : null;
      if (g) { stick(g.axes[0] || 0, -(g.axes[1] || 0)); for (const [k, i] of Object.entries(PAD)) if (g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > .4)) out[k] = true; }
      taps.clear(); return out;
    },
    dispose() { off.forEach(f => f()); if (box) box.remove(); let_go(); }
  };
  if (touch) {
    const doc = el.ownerDocument, make = (style, text) => { const n = doc.createElement(text ? 'button' : 'div'); n.style.cssText = 'position:absolute;touch-action:none;user-select:none;pointer-events:auto;border-radius:50%;border:1px solid #fff8;background:#0006;color:#fff;font:600 13px system-ui;' + style; if (text) { n.type = 'button'; n.textContent = text; } return n; };
    box = doc.createElement('div'); box.style.cssText = 'position:absolute;inset:0;pointer-events:none'; const ring = make('left:20px;bottom:20px;width:120px;height:120px'), knob = make('left:40px;top:40px;width:40px;height:40px;pointer-events:none'); ring.append(knob); box.append(ring); let on = null;
    const point = e => { if (e.type === 'pointerdown' ? on !== null : on !== e.pointerId) return; e.preventDefault(); if (e.type === 'pointerdown') { on = e.pointerId; ring.setPointerCapture(on); } const q = ring.getBoundingClientRect(); let x = 0, y = 0; if (/down|move/.test(e.type)) { x = (e.clientX - q.left - 60) / 50; y = -(e.clientY - q.top - 60) / 50; const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; } else on = null; finger = [x, y]; knob.style.transform = `translate(${x * 40}px,${-y * 40}px)`; };
    for (const e of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) add(ring, e, point);
    [['jump', 'Jump', 20, 20], ['roll', 'Roll', 100, 20], ['climb', 'Climb', 20, 100]].forEach(([name, text, right, bottom]) => { const n = make(`right:${right}px;bottom:${bottom}px;width:68px;height:68px`, text); add(n, 'pointerdown', e => { e.preventDefault(); n.setPointerCapture(e.pointerId); me.press(name, true); }); for (const e of ['pointerup', 'pointercancel']) add(n, e, () => me.press(name, false)); box.append(n); });
    (el.parentElement || doc.body).append(box);
  }
  return me;
}

const FuseCharacter = { BODY, MOVES, PRESETS, settings, create, controls };
if (typeof module !== 'undefined' && module.exports) module.exports = FuseCharacter; else root.FuseCharacter = FuseCharacter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
