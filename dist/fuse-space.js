// Fuse Space, part of Fuse Engine 0.10.0. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
(function (root) {
'use strict';
// ---- Fuse Space: sound in a space. Which way it comes from, walls that muffle it, rooms that ring, and the pitch of things going by.
//   const space = FuseSpace.create({ sound, engine }); space.zone('cave', { node: 'Cave', seconds: 3 });
//   sound.play('bat', { node: 'Bat', space: { hrtf: true, doppler: 1 } });        // sound.update() once a frame does the rest

class FuseSpaceError extends Error { constructor(m) { super(m); this.name = 'FuseSpaceError'; this.code = 'unsupported'; } }
const refuse = m => new FuseSpaceError(m), hold = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], along = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const CURVES = {
  smooth: (d, a, b) => hold(1 - (d - a) / Math.max(1e-6, b - a), 0, 1) ** 2, linear: (d, a, b) => hold(1 - (d - a) / Math.max(1e-6, b - a), 0, 1),
  natural: (d, a, b) => d <= a ? 1 : a / d * hold((b - d) / Math.max(1e-6, b * .2), 0, 1) // half as loud at twice as far, as in the open, and gone by the end of its range
};
/** How loud something is at a distance: a name, a function of (distance, inner, range), or [[distance, loudness], ...]. */
function fallOff(curve, d, inner, range) {
  if (d >= range) return 0; if (d <= inner && !Array.isArray(curve)) return 1; if (typeof curve === 'function') return Math.max(0, +curve(d, inner, range) || 0); if (!Array.isArray(curve)) return CURVES[curve](d, inner, range);
  if (d <= curve[0][0]) return curve[0][1]; for (let i = 1; i < curve.length; i++) if (d < curve[i][0]) { const [a, b] = [curve[i - 1], curve[i]]; return a[1] + (b[1] - a[1]) * (d - a[0]) / (b[0] - a[0]); } return curve[curve.length - 1][1];
}
/** A sound that faces a way: { inner, outer: whole angles in radians, outside: how loud it is behind }. to: from the sound to the ear. */
function coneAt(cone, facing, to) { const l = Math.hypot(...to); if (!l) return 1; const a = 2 * Math.acos(hold(dot(unit(facing), to) / l, -1, 1)), inner = cone.inner ?? Math.PI / 2, outer = Math.max(inner + 1e-6, cone.outer ?? Math.PI), out = cone.outside ?? .2; return a <= inner ? 1 : a >= outer ? out : 1 + (out - 1) * (a - inner) / (outer - inner); }
/** How far inside a room a point is, in metres; less than nought outside. */
const depthIn = (z, p) => z.radius ? z.radius - Math.hypot(...less(p, z.centre)) : Math.min(...[0, 1, 2].map(k => Math.min(p[k] - z.min[k], z.max[k] - p[k])));
/** The change of pitch from speeds along the line between, in metres a second, towards each other being more than nought. */
const shift = (source, ear, speed = 343) => hold((speed + hold(ear, -speed * .9, speed * .9)) / (speed - hold(source, -speed * .9, speed * .9)), .5, 2);
const KNOWN = ['hrtf', 'curve', 'inner', 'cone', 'walls', 'wet', 'doppler'];

/**
 * sound: from FuseEngine.sound(). engine: for its nodes and walls. ear: a node to hear from, instead of the camera. turn: which way it faces, as the 'camera' does or as the 'node'.
 * hrtf, curve, inner, walls, wet, doppler: what each sound does unless it says. most: how many may use HRTF at once. rays: how many lines are looked along each frame, for walls.
 * walls: true, or a function of your own (from, to) => 0 to 1. wall: { quieter, tone }: how loud and how dull a sound is through one. speed: of sound, in metres a second.
 */
function create({ sound, engine = null, ear: earNode = null, turn = 'camera', hrtf = false, most = 8, curve = 'smooth', inner = null, walls = !!engine, wet = 1, doppler = 0, rays = 4, wall = {}, speed = 343 } = {}) {
  if (!sound || typeof sound.use !== 'function') throw refuse('Fuse Space needs the sound it works on: FuseSpace.create({ sound, engine }), from Fuse Engine 0.10 or newer.'); const quieter = wall.quieter ?? .35, tone = wall.tone ?? 700, rooms = new Map, usual = { hrtf, curve, inner, walls, wet, doppler }; check(usual, 'create()');
  let audio = null, hub = null, flat = null, ears = null, wasEar = null, last = 0, turnOf = 0, cast = 0, using = 0, earAt = earNode, earTurn = turn, skipped = new Set, model = null;
  function check(o, where) { for (const k in o) if (!KNOWN.includes(k)) throw refuse(`A sound in a space has no setting called ${k}: it has ${KNOWN.join(', ')}.`); const c = o.curve; if (c != null && typeof c !== 'function' && !CURVES[c] && !(Array.isArray(c) && c.length && c.every((q, i) => q.length === 2 && (!i || q[0] > c[i - 1][0])))) throw refuse(`The curve in ${where} must be smooth, linear, natural, a function, or [[distance, loudness], ...] with the distances rising.`); return o; }
  const of = v => v.air ||= { ...usual, ...check(v.space, v.clip) }, slide = (p, x, s = .03) => p.setTargetAtTime(x, audio.currentTime, s);
  const nodeNo = n => { const f = engine && engine.flat; if (!f || !f.world) return -1; return typeof n === 'number' ? n : f.model.nodes.findIndex(q => q && q.name === n); }, placeOf = n => { const i = nodeNo(n); return i >= 0 && engine.flat.world[i] || null; };
  /** What lies under a node, itself too. */
  const under = n => { const f = engine && engine.flat, i = nodeNo(n), s = new Set, go = k => { const q = f.model.nodes[k]; if (!q || s.has(k)) return; s.add(k); q.children.forEach(go); }; if (f && i >= 0) go(i); return s; };

  // from the sound to the ear, or on a flat screen only across it
  function reach(p) { const d = less(p, ears.eye); return flat ? along(d, ears.fwd, -dot(d, ears.fwd)) : d; }
  function hear(p, v, ear) {
    if (!ears) ears = turned(ear); const o = of(v), d = reach(p), far = Math.hypot(...d), range = v.range, near = o.inner ?? Math.min(1, range / 4); let gain = fallOff(o.curve, far, near, range);
    if (o.cone && gain) { const m = v.node != null && placeOf(v.node), f = o.cone.facing || (m ? [m[8], m[9], m[10]] : null); if (f) gain *= coneAt(o.cone, f, d.map(x => -x)); } if (v.block) gain *= 1 - v.block * (1 - quieter);
    v.off = d; v.far = far; v.near = near; const x = dot(d, ears.right); return { gain, pan: far < .01 ? 0 : flat ? hold(x / flat * .8, -.8, .8) : hold(x / Math.max(far, near, .01), -.8, .8) };
  }
  const turned = e => ({ ...e, fwd: unit(cross(e.up || [0, 1, 0], e.right)) });
  /** Where the direction points, with the ear at 0 and looking down -z. Very near sounds are drawn in front, so they do not jump from side to side. */
  const local = v => { const k = v.near ? Math.min(1, v.far / v.near) : 1, l = v.far || 1, up = ears.up || [0, 1, 0]; return [dot(v.off, ears.right) / l * k, dot(v.off, up) / l * k, -dot(v.off, ears.fwd) / l * k - (1 - k) - (flat ? .5 : 0)]; };
  /** A browser fetches what HRTF needs when it is first asked for, and Firefox is silent until it has it. So: ask early, listen for a click that comes through, and pan until then. */
  let heads = false, warming = null, held = null;
  function warm(a) {
    if (warming) return warming; const Off = globalThis.OfflineAudioContext; if (!a || !a.createPanner || !Off || typeof Off !== 'function') { heads = !!(a && a.createPanner); return warming = Promise.resolve(heads); }
    const ask = c => { const h = c.createPanner(); h.panningModel = 'HRTF'; return h; }; held = ask(a);
    return warming = (async () => { for (let i = 0; i < 100 && !gone; i++) { try { const c = new Off(2, 2048, a.sampleRate), b = c.createBuffer(1, 64, a.sampleRate), n = c.createBufferSource(), h = ask(c); b.getChannelData(0).fill(1); n.buffer = b; n.connect(h); h.connect(c.destination); n.start(); if ((await c.startRendering()).getChannelData(0).some(x => Math.abs(x) > 1e-6)) return heads = true; } catch { return false; } await new Promise(k => setTimeout(k, 50)); } return false; })();
  }
  let gone = false;
  function headOn(v, now) {
    const n = v.nodes; if (!n.head) { const g = audio.createGain(), h = audio.createPanner(); h.panningModel = 'HRTF'; h.distanceModel = 'linear'; h.rolloffFactor = 0; const q = local(v); ['positionX', 'positionY', 'positionZ'].forEach((k, i) => { h[k].value = q[i]; }); g.gain.value = 0; n.end.connect(g); g.connect(h); h.connect(n.to); n.head = h; n.headGain = g; }
    n.on = true; clearTimeout(n.wait); if (now) { n.headGain.gain.value = 1; n.sideGain.gain.value = 0; } else { slide(n.headGain.gain, 1); slide(n.sideGain.gain, 0); }
  }
  function headOff(v) { const n = v.nodes; n.on = false; slide(n.headGain.gain, 0); slide(n.sideGain.gain, 1); n.wait = setTimeout(() => { if (n.on || !n.head) return; n.end.disconnect(n.headGain); n.headGain.disconnect(); n.head.disconnect(); n.head = n.headGain = null; }, 400); }
  /** One look from the ear towards a sound: 1 if something is in the way. Three places in the ear are taken in turn, so an edge is soft. */
  function look(v, k) {
    const at = v.last; if (!at) return 0; cast++; const from = along(ears.eye, ears.right, [0, .25, -.25][k % 3]); if (typeof walls === 'function') return hold(+walls(at, from) || 0, 0, 1); const d = less(at, from), far = Math.hypot(...d); if (!engine || !engine.ray || far < .05) return 0;
    if (v.self === undefined || v.selfOf !== engine.flat) { v.selfOf = engine.flat; v.self = v.node != null ? under(v.node) : new Set; } const hit = engine.ray(from, d.map(x => x / far), { far: far - .02, skip: n => v.self.has(n) || skipped.has(n) }); return hit ? 1 : 0;
  }
  const muffle = (v, now) => { const p = v.nodes.dull, top = audio.sampleRate / 2; if (!p) return; const f = top * (tone / top) ** v.block; if (now) p.frequency.value = f; else slide(p.frequency, f, .06); };

  const hook = {
    ear(e, camera) {
      const c = camera && camera.projection === 'orthographic' ? camera : null, screen = engine && engine.canvas; flat = c ? (c.orthoHeight || 2) / 2 * (screen && screen.height ? screen.width / screen.height : 16 / 9) : null;
      const m = earAt != null && placeOf(earAt); ears = turned(m ? earTurn === 'node' ? { eye: [m[12], m[13], m[14]], right: unit([-m[0], -m[1], -m[2]]), up: unit([m[4], m[5], m[6]]) } : { ...e, eye: [m[12], m[13], m[14]] } : e); return ears; // a model faces +z, so its right is the other way
    },
    hear,
    join(v, a, to, h) { // the sound's own loudness, then walls, then a way to go: left and right, or HRTF
      if (audio !== a) { audio = a; hub = a.createGain(); } const o = of(v), n = v.nodes = { to, end: v.gain, sideGain: a.createGain(), side: a.createStereoPanner ? a.createStereoPanner() : null, head: null }; v.last = typeof v.at === 'function' ? v.at() : v.at || (m => m && [m[12], m[13], m[14]])(placeOf(v.node));
      if (o.walls) { n.dull = a.createBiquadFilter(); n.dull.type = 'lowpass'; n.dull.Q.value = 0; v.gain.connect(n.dull); n.end = n.dull; if (h && h.gain) { const b = look(v, 0); v.looks = [b, b, b]; v.block = b; if (b) { v.gain.gain.cancelScheduledValues(0); v.gain.gain.value *= 1 - b * (1 - quieter); v.heard *= 1 - b * (1 - quieter); } } else v.block = 0; muffle(v, true); }
      n.end.connect(n.sideGain); if (n.side) { n.sideGain.connect(n.side); n.side.connect(to); if (h) n.side.pan.value = h.pan; } else n.sideGain.connect(to); if (o.wet > 0) { let w = hub; if (o.wet !== 1) { w = n.wet = a.createGain(); w.gain.value = o.wet; w.connect(hub); } n.end.connect(w); }
      if (o.hrtf && most > 0) warm(a); if (o.hrtf && heads && v.off && using < most) { using++; headOn(v, true); } return () => { clearTimeout(n.wait); if (n.on) using = Math.max(0, using - 1); n.on = false; for (const q of [n.dull, n.sideGain, n.side, n.headGain, n.head, n.wet]) if (q) q.disconnect(); };
    },
    step(list, e, pace) {
      const whole = typeof audio?.startRendering === 'function', now = !audio ? 0 : whole ? audio.currentTime : performance.now() / 1000, dt = now - last, mix = 1 - Math.exp(-Math.min(1, dt) / .06); if (engine && engine.flat !== model || !skipped.size) { model = engine && engine.flat; skipped = earAt != null ? under(earAt) : new Set; for (const z of rooms.values()) if (z.node != null) for (const k of under(z.node)) skipped.add(k); }
      const moved = wasEar && dt > 0 ? less(ears.eye, wasEar).map(x => x / dt) : [0, 0, 0]; if (dt > 0) { wasEar = ears.eye; last = now; hook.speed = Math.hypot(...moved) > 150 ? [0, 0, 0] : along((hook.speed || [0, 0, 0]).map(x => x * (1 - mix)), moved, mix); } cast = 0;
      const pick = most > 0 && heads ? list.filter(v => v.air.hrtf && v.off && v.heard > 0 && !v.asleep).sort((a, b) => b.heard * (b.nodes.on ? 1.3 : 1) - a.heard * (a.nodes.on ? 1.3 : 1)).slice(0, most) : []; using = pick.length; for (const v of list) if (v.nodes.on && !pick.includes(v)) headOff(v); for (const v of pick) if (!v.nodes.on) headOn(v);
      for (const v of list) {
        if (!v.off) continue; const n = v.nodes, x = dot(v.off, ears.right); if (n.side) slide(n.side.pan, v.far < .01 ? 0 : flat ? hold(x / flat * .8, -.8, .8) : hold(x / Math.max(v.far, v.near, .01), -.8, .8)); if (n.on) { const q = local(v); slide(n.head.positionX, q[0]); slide(n.head.positionY, q[1]); slide(n.head.positionZ, q[2]); }
        const k = +v.air.doppler; if (k && dt > 0 && v.last) { const s = v.was ? less(v.last, v.was).map(q => q / dt) : [0, 0, 0]; v.was = v.last; v.speed = Math.hypot(...s) > 150 ? [0, 0, 0] : along((v.speed || [0, 0, 0]).map(q => q * (1 - mix)), s, mix); const l = v.far || 1; pace(v, v.far < .05 ? 1 : shift(-dot(v.speed, v.off) / l * k, dot(hook.speed, v.off) / l * k, speed)); }
      }
      const due = list.filter(v => v.nodes.dull && v.off && !v.asleep && v.far < v.range); for (let i = 0, all = Math.min(rays, due.length * 3); i < all; i++) { const v = due[turnOf++ % due.length]; v.eyeNo = ((v.eyeNo ?? 0) + 1) % 3; (v.looks ||= [0, 0, 0])[v.eyeNo] = look(v, v.eyeNo); v.block = (v.looks[0] + v.looks[1] + v.looks[2]) / 3; muffle(v); }
      if (!audio) return; let sum = 0; for (const z of rooms.values()) { if (z.node != null) boxOf(z); z.w = z.min || z.radius ? hold(depthIn(z, ears.eye) / Math.max(1e-6, z.edge) , 0, 1) : 0; sum += z.w; }
      for (const z of rooms.values()) { const g = z.w * z.level / Math.max(1, sum); if (g > 0 && !z.gain) { z.gain = audio.createGain(); z.gain.gain.value = hook.begun ? 0 : g; z.gain.connect(sound.out(z.bus).to); } if (g > 0 && !z.on) { clearTimeout(z.wait); z.on = true; hub.connect(z.gain); } if (z.gain) slide(z.gain.gain, g, .08); if (!(g > 0) && z.on) { z.on = false; if (!whole) z.wait = setTimeout(() => { if (!z.on && z.gain) try { hub.disconnect(z.gain); } catch { /* not joined */ } }, 800); } } hook.begun = true;
    }
  };
  /** The box round a node and what hangs from it, wherever it is now, seen or not. */
  function boxOf(z) { const f = engine && engine.flat; if (!f) return; if (z.items !== f.items || z.count !== f.items.length) { z.items = f.items; z.count = f.items.length; const u = under(z.node); z.mine = f.items.filter(it => u.has(it.node)); } z.min = z.max = null; for (const it of z.mine) { z.min = z.min ? z.min.map((v, k) => Math.min(v, it.lo[k])) : [...it.lo]; z.max = z.max ? z.max.map((v, k) => Math.max(v, it.hi[k])) : [...it.hi]; } }
  const api = {
    /** A room that rings while the ear is in it: a node, a box { min, max } or a ball { centre, radius }. seconds and tone: how long and how bright. level: how much. edge: how many metres in from its walls it takes to come up to that. to: the group it is heard in. null takes it away. */
    zone(name, d) {
      const was = rooms.get(name); if (d == null) { if (was) { rooms.delete(name); if (was.gain) { if (was.on) hub.disconnect(was.gain); was.gain.disconnect(); } skipped = new Set; } return api; } const z = { seconds: 1.8, tone: 5000, level: .5, edge: 1, to: 'effects', ...(was && was.set), ...d }, three = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
      if (z.node == null && !(three(z.min) && three(z.max)) && !(three(z.centre) && z.radius > 0)) throw refuse(`${name} needs a node, a box { min, max } or a ball { centre, radius }.`); if (z.node != null && !engine) throw refuse(`${name} follows a node, so FuseSpace.create() needs the engine.`); const bus = `room ${name}`; sound.bus(bus, { reverb: { seconds: z.seconds, tone: z.tone }, to: z.to }); rooms.set(name, { ...z, set: { ...(was && was.set), ...d }, bus, w: 0, gain: was?.gain, on: was?.on }); skipped = new Set; return api;
    },
    /** Hears from a node, or from the camera with null. turn: which way it faces, as the 'camera' or the 'node' does. */
    ear(node, { turn: t = earTurn } = {}) { if (!['camera', 'node'].includes(t)) throw refuse("turn is 'camera' or 'node'."); earAt = node ?? null; earTurn = t; wasEar = null; skipped = new Set; return api; },
    /** Fetches what HRTF needs before the first sound asks for it. Until it is there, those sounds are panned. true once it can be used. */
    ready() { const o = sound.out('effects'); return o ? warm(o.audio) : Promise.resolve(false); },
    /** For tests and tools: how many use HRTF, how many lines were looked along in the last frame, and how much each room is heard. */
    stats: () => ({ hrtf: using, rays: cast, rooms: Object.fromEntries([...rooms].map(([k, z]) => [k, +z.w.toFixed(3)])) }),
    dispose() { gone = true; held = null; for (const k of [...rooms.keys()]) api.zone(k, null); sound.use(null); }
  };
  if (!['camera', 'node'].includes(turn)) throw refuse("turn is 'camera' or 'node'."); sound.use(hook); return api;
}

const FuseSpace = { create };
if (typeof module !== 'undefined' && module.exports) module.exports = FuseSpace; else root.FuseSpace = FuseSpace;
})(typeof globalThis !== 'undefined' ? globalThis : this);
