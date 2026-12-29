// A small level in code, along +X, that needs every move of the Parkour set to finish. Each part ends at a door as high as the sky, and the door opens
// when the part's move has been done inside it. The gap, the beam and the pool ask for theirs by their shape as well.
const EAST = -Math.PI / 2; // the camera's turn that makes forwards +X
export const PARTS = [ // name of the move, where the part begins and ends, and what the player does in it: (x) => input
  { move: 'run', from: 0, to: 4, play: () => ({ y: 1, sprint: true }) },
  { move: 'step', from: 4, to: 8, play: () => ({ y: 1 }) }, // a low step across the way
  { move: 'jump', from: 8, to: 13, play: x => ({ y: 1, sprint: true, jump: x > 9.3 && x < 12 }) }, // a gap too wide to walk
  { move: 'vault', from: 13, to: 17, play: () => ({ y: 1, climb: true }) }, // a thin wall
  { move: 'slide', from: 17, to: 23, play: x => ({ y: 1, sprint: true, roll: x > 17.8 }) }, // a beam at .7
  { move: 'roll', from: 23, to: 26, play: x => ({ y: 1, roll: x > 24 }) },
  { move: 'mantle', from: 26, to: 31, play: () => ({ y: 1, climb: true }) }, // up on a block 1.75 high
  { move: 'landRoll', from: 31, to: 36, play: (x, me) => ({ y: 1, roll: me.rise < -7 }) }, // down off it
  { move: 'swim', from: 36, to: 43, play: x => ({ y: 1, jump: x > 40.6 && x < 41.4 }) }, // a pool, and up out of it
  { move: 'wallRun', from: 43, to: 51, play: (x, me) => ({ y: 1, sprint: true, jump: x > 45.2 && x < 47 && me.move !== 'wallRun' }) }, // a gap too wide to jump, with a wall beside it
  { move: 'hang', from: 51, to: 57, play: (x, me) => ({ y: 1, jump: me.move === 'hang' ? me.time > .3 : x > 53.1 && (me.grounded || me.move === 'jump') }) }, // a block 2.4 high: too high to climb from the ground
  { move: 'shimmy', from: 57, to: 65, play: (x, me, z) => ({ y: 1, x: me.move === 'hang' || me.move === 'shimmy' ? (z < 1.15 ? 1 : 0) : 0, jump: me.move === 'hang' ? z > 1.1 && me.time > .2 : x > 59.1 && x < 60 && (me.grounded || me.move === 'jump') }) }, // the same, with something on top but at one end
  { move: 'doubleJump', from: 65, to: 73, play: (x, me) => ({ y: 1, sprint: true, jump: x > 66.6 && (me.grounded || (me.move === 'jump' ? me.rise > 1 : me.rise < -1)) }) } // a gap that takes two
];
const FROM = { landRoll: 0, mantle: 0, hang: 2.4, shimmy: 2.4, doubleJump: 2.4 }; // the feet of the doors that stand on something
export function build(P) {
  const w = P.createWorld(), { box } = P.shapes, solid = (id, x0, x1, y0, y1, z = 4, more = {}) => P.addBody(w, { id, shape: box(x1 - x0, y1 - y0, z), p: [(x0 + x1) / 2, (y0 + y1) / 2, 0], ...more });
  solid('start', -3, 9.6, -1, 0); solid('floor', 11.6, 37, -1, 0); solid('pool bed', 37, 41, -4, -3); solid('end', 41, 46, -4, 0); solid('landing', 49.8, 60, -4, 0); solid('last', 70.6, 78, 1, 2.4);
  for (const s of [-1, 1]) P.addBody(w, { id: `side${s}`, shape: box(90, 14, 1), p: [35, 4, s * 2.4] });
  solid('kerb', 5.5, 6.5, 0, .5); solid('wall', 15, 15.22, 0, .9); solid('beam', 20, 20.6, .7, 3); solid('block', 28.5, 32, 0, 1.75);
  solid('side wall', 45.4, 49.8, -1, 4, 1.4); P.bodyOf(w, 'side wall').p[2] = 1.15; solid('high', 54, 58, 0, 2.4); solid('shelf', 60, 67, 0, 2.4); solid('lid', 60.2, 64, 2.4, 6, 2.5); P.bodyOf(w, 'lid').p[2] = -.65;
  solid('water', 37, 41, -3, -.3, 4, { trigger: true, layer: 'water' });
  for (const p of PARTS) solid('door ' + p.move, p.to, p.to + .1, FROM[p.move] ?? -3, 11);
  P.addBody(w, { id: 'me', kind: 'character', shape: P.shapes.capsule(.28, .86), p: [-1, .43, 0], mass: 40, layer: 'player' });
  return w;
}
export const ALL = { doubleJump: true }; // Parkour, and the one move it leaves off
/** Plays it with a new hero each time. Returns { finished, seconds, log, stuckIn }. */
export function play(P, C, how = ALL, { seconds = 90, dt = 1 / 60, each = null } = {}) {
  const w = build(P), hero = C.create(P, w, 'me', how), log = [], done = new Set; let part = 0, t = 0, foot = 0;
  for (; t < seconds; t += dt) {
    const b = P.bodyOf(w, 'me'), x = b.p[0], p = PARTS[part]; if (!p) break; if (b.p[1] < -5) break;
    const before = foot; foot = b.p[1] - b.shape.h - b.shape.r;
    const told = hero.step({ ...p.play(x, hero.now, b.p[2]), heading: EAST }, dt); if (each) each(w, hero); P.step(w, dt); log.push(...told.map(e => ({ ...e, x, part: p.move })));
    const inside = x > p.from - .5 && x < p.to, now = hero.now;
    if (inside && ((p.move === 'run' && now.move === 'run' && now.speed > 2.4) || (p.move === 'step' && now.grounded && foot > .49 && foot - before < .56 && !log.some(e => e.part === 'step' && e.type === 'start')) || told.some(e => e.type === (p.move === 'jump' ? 'land' : 'end') && (p.move === 'jump' ? x > 11.6 : e.move === p.move && e.done)) || (p.move === 'swim' && now.move === 'swim'))) done.add(p.move);
    if (done.has(p.move)) { P.removeBody(w, 'door ' + p.move); if (x > p.to) part++; }
  }
  return { finished: part === PARTS.length, seconds: t, log, stuckIn: PARTS[part]?.move ?? null, world: w, hero };
}
