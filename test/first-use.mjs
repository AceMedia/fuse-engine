// Building shaders where the browser cannot say when one is finished (Firefox). The card is made up: it does one thing after another on a clock of its own, and a question about a
// program stops the page until everything begun before it is done, which is what Firefox does.
import fs from 'fs'; import path from 'path'; import assert from 'assert'; const src = path.join(path.dirname(new URL(import.meta.url).pathname), '../src'), X = {};
new Function('globalThis', fs.readdirSync(src).filter(f => /^\d.*\.js$/.test(f)).sort().map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n') + ';globalThis.X={GL,Line,Engine,FuseEngine,MODES,soon}')(X); const { GL, Line, Engine, FuseEngine, MODES } = X.X;
let n = 0; const ok = (what, more = '') => { n++; console.log('ok  ', what, more); }, EACH = 12, rest = ms => new Promise(k => setTimeout(k, ms));
function card({ par = false, broken = '' } = {}) {
  let free = 0, using = null, no = 0; const now = () => performance.now(), log = { stops: [], order: [], most: 0, busy: 0, dead: 0 }, wait = until => { const t = now(); while (now() < until) { /* the page stands still */ } if (now() - t > .5) log.stops.push(now() - t); };
  const own = {
    COMPILE_STATUS: 1, LINK_STATUS: 2, ACTIVE_UNIFORMS: 3, COMPLETION_STATUS_KHR: 4, CURRENT_PROGRAM: 5, TIMEOUT_EXPIRED: 6, ALREADY_SIGNALED: 7, isContextLost: () => own.lost, lost: false, getExtension: k => k === 'KHR_parallel_shader_compile' ? par ? own : null : {}, createShader: () => ({}), shaderSource: (s, t) => { s.t = t; }, createProgram: () => ({ no: ++no, s: [] }), attachShader: (p, s) => p.s.push(s),
    linkProgram: p => { p.done = free = Math.max(free, now()) + EACH; log.order.push(p); log.most = Math.max(log.most, log.order.filter(q => q.done > now()).length); }, getProgramParameter: (p, k) => { if (k === 4) return now() >= p.done; if (k === 2) { if (p.gone) log.dead++; wait(par ? p.done : free); return !(broken && p.s.some(s => s.t.includes(broken))); } return 0; },
    getProgramInfoLog: () => 'broken on purpose', getShaderInfoLog: () => '', deleteProgram: p => { if (p) p.gone = true; }, useProgram: p => { using = p; }, getParameter: k => k === 5 ? using : 4096, fenceSync: () => ({ at: free }), clientWaitSync: f => now() >= f.at ? 7 : 6
  }; return { log, gl: new Proxy(own, { get: (t, k) => k in t ? t[k] : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? k : () => { }, set: (t, k, v) => { t[k] = v; return true; } }) };
}
const glOf = o => { const c = card(o), g = Object.assign(Object.create(GL.prototype), { gl: c.gl, progs: {}, held: new Map, bytes: 0, par: c.gl.getExtension('KHR_parallel_shader_compile') }); if (!g.par) g.line = new Line(c.gl, q => g.launch(q), q => g.finish(q)); return { ...c, g }; };
const ALL = ['shade', 'join', 'copy', 'geo', 'shadow', 'spec', 'resize', 'line', 'show', 'clean0', 'clean', 'over', 'mask', 'around', 'sprite', 'grade'], name = (g, p) => Object.keys(g.progs).find(k => g.progs[k].p === p), order = (g, log) => log.order.map(p => name(g, p));

{ // sixteen, begun together
  const { g, gl, log } = glOf(), mine = {}; ALL.forEach(k => g.start(k)); assert.equal(log.order.length, 0); assert.equal(g.ready('shade'), false); gl.useProgram(mine); await g.until(ALL);
  assert.equal(log.most, 1); assert.deepEqual(log.stops, []); assert.deepEqual(order(g, log), ALL); assert.equal(gl.getParameter(gl.CURRENT_PROGRAM), mine); for (const k of ALL) g.use(k); assert.deepEqual(log.stops, []); ok('sixteen are built one after another, and the page never stands still');
}
{ // what is on screen goes first
  const { g, log } = glOf(); ALL.forEach(k => g.start(k)); await g.until(['grade', 'sprite']); assert.deepEqual(order(g, log).slice(0, 2), ['grade', 'sprite']); assert(log.order.length < 5); await g.until(ALL); assert.equal(log.order.length, ALL.length); ok('what is needed now jumps the queue, in the order given');
}
{ // one wanted this moment
  const { g, log } = glOf(); ALL.forEach(k => g.start(k)); const q = g.use('clean'); assert(q.u); assert.equal(log.stops.length, 1); assert(log.stops[0] < EACH * 2, String(log.stops)); await g.until(ALL); assert.equal(log.order.length, ALL.length); assert.equal(new Set(log.order).size, ALL.length); ok('one that cannot wait is waited for by itself, and built once');
}
{ // a broken one, a closed viewer and a lost card
  const { g, log } = glOf({ broken: 'uBones' }); g.start('bend'); g.start('copy'); await g.until(['bend', 'copy']); assert.throws(() => g.use('bend'), e => e.code === 'unsupported' && /bend shader did not compile here: .*broken on purpose/s.test(e.message)); assert(g.use('copy').u); ok('a broken one does not hold up the rest, and says why when it is used');
  ALL.forEach(k => g.start(k)); await rest(EACH); g.freeAll(); const k = log.order.length; await rest(EACH * 3); assert.equal(log.order.length, k); assert.equal(log.dead, 0); ok('closing stops the queue'); const b = glOf(); ALL.forEach(k => b.g.start(k)); await rest(EACH); b.gl.lost = true; await rest(EACH * 3); assert(b.log.order.length < 4); assert.equal(b.g.line.on, false); ok('and so does a lost card');
}
{ // the live view, and nothing that was there before has been written over
  for (const [f, name] of [['60-gl.js', 'GL'], ['70-engine.js', 'Engine']]) { const own = fs.readFileSync(path.join(src, f), 'utf8').split('class ' + name + ' {')[1].split('\n}')[0], all = [...own.matchAll(/^  (?:async )?(\w+)\(.*?\) \{/gm)].map(m => m[1]); assert.equal(new Set(all).size, all.length, name); assert(all.length > 10); }
  const { g, log } = glOf(); ALL.forEach(k => g.start(k)); let drew = 0, clash = 0; while (g.line.on) { if (g.mayDraw()) { drew++; if (log.order.some(p => p.done > performance.now())) clash++; } await rest(4); } assert.equal(clash, 0); assert(drew >= ALL.length - 2, String(drew)); assert.equal(glOf({ par: true }).g.mayDraw(), true); ok('the live view waits while one is being built, and has a turn before the next', drew + ' turns');
}
{ // with the extension nothing has changed: all at once, by the browser's own word
  const { g, log } = glOf({ par: true }); ALL.forEach(k => g.start(k)); assert.equal(log.order.length, ALL.length); assert.equal(g.ready('shade'), false); assert.equal(g.line, undefined); await g.until(ALL); assert.deepEqual(log.stops, []); ok('where the browser can say, all are begun at once as before');
}
{ // the first draw with a new program is finished, and the page has a frame, before it is shown; after that nothing is waited for
  const { g, gl } = glOf({ par: true }), said = [], was = globalThis.requestAnimationFrame, fence = gl.fenceSync; gl.fenceSync = () => { said.push('card'); return fence(); }; globalThis.requestAnimationFrame = f => { said.push('frame'); setTimeout(f, 1); };
  try { await g.until(['shade']); g.use('shade'); said.length = 0; await g.calm(); assert.deepEqual(said, ['card', 'frame']); g.use('shade'); await g.calm(); assert.deepEqual(said, ['card', 'frame']); } finally { globalThis.requestAnimationFrame = was; } ok('and the page has a frame between the first draw of a new shader and the showing of it');
}
{ // shaders of your own
  const { gl, log } = card({ broken: 'nonsense' }), s = FuseEngine.shaders(gl); for (let i = 0; i < 16; i++) s.add('p' + i, 'v' + i, i === 3 ? 'nonsense' : 'f' + i); assert.equal(s.ready('p9'), false); await s.all(); assert.equal(log.most, 1); assert.deepEqual(log.stops, []); assert(s.ready('p0')); assert.deepEqual(s.failed, [{ name: 'p3', why: '\nbroken on purpose' }]); assert.equal(log.order[0].s[0].t, 'v9'); assert(s.take('p9').no); assert.throws(() => s.take('p3'), /did not compile/); s.add('late', 'v', 'f'); assert(s.take('late')); s.dispose(); ok('FuseEngine.shaders does the same');
  const t = FuseEngine.shaders(gl); t.add('a', 'v', 'f'); const all = t.all(); gl.lost = true; await all; ok('and does not wait for ever on a lost card');
}
{ // warm: every mode, with how far it has got
  const { g, gl, log } = glOf(), e = Object.create(Engine.prototype), said = []; Object.assign(e, { g, gl, mode: 'solid', flat: null, options: { samples: 1, denoise: true, look: {}, stylised: {}, transparent: false }, world: {}, camera: {}, lights: null, overlay: { items: new Map }, sprites: { items: new Map }, particles: { items: new Map, shown: () => [] }, scene2d: { any: false } });
  await e.warm(MODES, { onProgress: p => said.push(p) }); assert.deepEqual(log.stops, []); const first = said[0], last = said.at(-1), names = order(g, log); assert.equal(first.done, 0); assert.equal(last.fraction, 1); assert.equal(last.done, names.length); assert(said.every((p, i) => !i || p.done > said[i - 1].done)); assert.equal(names[0], 'shade'); assert(names.includes('line') && names.at(-3).startsWith('trace:')); assert(Object.values(g.progs).every(q => q.u)); const k = names.length; await e.warm(MODES); assert.equal(log.order.length, k); await assert.rejects(e.warm('sepia'), /no mode called sepia/); ok('warm builds what every mode needs, the path tracer last, and says how far it has got', names.length + ' programs');
}
console.log(n, 'checks'); process.exit(0);
