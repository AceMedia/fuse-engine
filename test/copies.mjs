// Checks, without a browser, for copies drawn together: the same scene as when every one is laid out by itself, through any run of changes. The card is a stand-in.
import fs from 'fs'; import path from 'path'; const src = path.join(path.dirname(new URL(import.meta.url).pathname), '../src'), X = {}; new Function('globalThis', fs.readdirSync(src).filter(f => /^\d.*\.js$/.test(f)).sort().map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n') + ';globalThis.X={Engine,Flat,FuseEngine,readModel,mergeOptions,DEFAULTS,M,V,STRIDE,edgesOf,CELL}')(X); const { Engine, Flat, FuseEngine, readModel, mergeOptions, DEFAULTS, M, V, STRIDE, edgesOf, CELL } = X.X;
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, x); if (!v) bad++; }, near = (a, b, e = 1e-4) => a.length === b.length && Array.from(a).every((v, i) => Math.abs(v - b[i]) <= e), says = f => { try { f(); return false; } catch (e) { return e.code === 'unsupported' && e.message; } };
let seed = 5; const R = (n = 0) => { const v = (seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 1013904223 >>> 0) / 4294967296; return n ? Math.floor(v * n) : v; };
async function open(scene, together, rigidNodes) {
  const e = Object.create(Engine.prototype), gl = new Proxy({ isContextLost: () => true }, { get: (t, k) => t[k] ?? (() => { }) }), flat = new Flat(await readModel(scene, {}), together, rigidNodes);
  Object.assign(e, { flat, together, gl, g: { free() { }, held: new Map, bytes: 0 }, m: null, canvas: { width: 400, height: 200, clientWidth: 200, clientHeight: 100 }, camera: { position: [0, 0, 5], target: [0, 0, 0], fovY: .8 }, options: mergeOptions(DEFAULTS, {}), mode: 'preview', ears: {}, later: [], geometry: 1, info: {} }); e.fileLights(); Object.assign(e.info, e.makeFacts()); return e;
}
const ball = (material = 0, detail = 6) => { const b = FuseEngine.shapes.ball(1, detail); return { name: 'Ball', positions: b.positions, normals: b.normals, indices: b.indices, material }; }, tri = { name: 'Tri', positions: [0, 0, 0, 1, 0, 0, 0, 2, 0], material: 1 }, paint = [{ colour: [1, 0, 0] }, { colour: [0, 1, 0], alphaMode: 'MASK' }, { colour: [0, 0, 1, .5], alphaMode: 'BLEND' }];
const spot = () => M.trs([R() * 9, R() * 9, R() * 9], (q => { const l = Math.hypot(...q); return q.map(v => v / l); })([R() - .5, R() - .5, R() - .5, R()]), [.3 + R(), .3 + R(), (R(4) ? 1 : -1) * (.3 + R())]), node = (mesh, m = spot()) => ({ mesh, m });
// every triangle of a scene as words, sorted: places, the way it faces, material and colour
const soup = e => { const F = e.flat.laid(), out = []; for (let i = 0; i < F.triangles; i++) { let s = '', far = 0; if (F.idx[i * 3] === F.idx[i * 3 + 1]) continue; for (let k = 0; k < 3; k++) { const o = F.idx[i * 3 + k] * STRIDE; s += [0, 1, 2].map(j => { far += Math.abs(F.f[o + j]); return (F.f[o + j] + 1e-6).toFixed(3); }) + ':' + F.u[o + 10] + ',' + F.u[o + 7] + ';'; } out.push(s); } return out.sort().join('\n'); };
{
  const scene = () => ({ materials: paint, meshes: [ball(0, 54), tri, ball(0, 4)], nodes: [{ mesh: 0 }, { mesh: 1 }, { mesh: 2 }, {}] });
  const plain = await open(scene(), false), rigid = await open(scene(), false, [0]);
  const full = () => ({translation: [5, -1, .5], rotation: [0, 4, 0, 3], scale: [1, -1, 2]});
  const oldWorld = rigid.flat.world;
  for (const e of [plain, rigid]) {
    const x = full();
    e.setTransforms([[0, x], [0, { scale: 3 }], [1, x], [1, { translation: [7, 8, 9] }], [3, x]]);
    x.translation[0] = 20;
  }
  ok('independent rigid roots can keep the world list', rigid.flat.world === oldWorld);
  ok('complete poses and partial edits stay in order, including nodes without a mesh',
    soup(plain) === soup(rigid) && rigid.flat.world.every((m, i) => near(m, plain.flat.world[i], 0)) &&
    rigid.flat.world[3][12] === 5 && rigid.flat.world[1][13] === 8);
  const e = rigid, before = soup(e);
  ok('a later bad rotation cancels the whole list',
    says(() => e.setTransforms([[2, full()], [1, { rotation: [0, 0, 0, 0] }]])) && before === soup(e));
  const queued = full();
  e.busy = true;
  e.setTransforms([[1, queued], [1, { scale: 4 }]]);
  queued.translation[2] = -22;
  e.busy = false;
  e.catchUp();
  ok('a queued pose owns its numbers', e.flat.world[1][14] === .5 && e.flat.model.nodes[1].s[0] === 4);
}

{
  const scene = () => ({ materials: paint, meshes: [ball(0, 54), ball(2, 54), tri, ball(0, 54)], nodes: [0, 1, 2, 3, 3].map(mesh => ({ mesh })) });
  const a = await open(scene(), false), b = await open(scene(), false, [0, 1, 2, 3]);
  ok('large rigid nodes only when chosen, opaque and unshared', !a.flat.batches.length && b.flat.batches.length === 1 && b.flat.items[0].batch?.rigid);
  ok('rigid mesh leaves the streaming buffer', b.flat.vertices + b.flat.items[0].prim.pos.length / 3 === a.flat.vertices);
  const matrix = M.trs([3, -2, 1], [0, .6, 0, .8], [1.5, 2, .5]);
  for (const e of [a, b]) e.setTransform(0, matrix);
  ok('the same triangles after a rigid turn', soup(a) === soup(b));
}
{
  // Three separated patches and a short tail. Compare exact byte offsets,
  // including a light which sees geometry outside the camera.
  const matrix = x => M.trs([x, 0, 0], [0, 0, 0, 1], [1, 1, 1]);
  const positions = new Float32Array(4000 * 3), indices = new Uint32Array(128 * 3 * 36 + 3);
  for (let i = 0; i < 3; i++) {
    positions.set([4 * i, 0, 0, 4 * i + .2, 0, 0, 4 * i, .2, 0], 9 * i);
    for (let k = i * 36 * 128; k < (i + 1) * 36 * 128; k++) indices[k] = 3 * i + k % 3;
  }
  indices.set([0, 1, 2], indices.length - 3);
  const e = await open({ materials: paint, meshes: [{ positions, indices, material: 0 }], nodes: [{ mesh: 0 }] }, false, [0]);
  const b = e.flat.batches[0], c = { b, shape: { count: indices.length } }, calls = [];
  e.gl.drawElementsInstanced = (_, count, type, bytes, copies) => calls.push(bytes, count, copies);
  const draw = vp => {
    calls.length = 0;
    const tally = { of: 0, triangles: 0, copies: 0, draws: 0 };
    e.drawRigid(c, vp, tally);
    return tally;
  };
  const n = 128 * 36, a = draw(M.id());
  ok('fallback draws through gaps including the partial last block', near(calls, [0, indices.length, 1]) && a.triangles === a.of && a.of === indices.length / 3 && a.draws === 1);
  e.g.rigidMulti = { multiDrawElementsInstancedWEBGL(mode, counts, from, type, offsets, start, instances, base, size) {
    for (let i = 0; i < size; i++) calls.push(offsets[start + i], counts[from + i], instances[base + i]);
  } };
  const batch = draw(M.id());
  ok('one multi-draw preserves disjoint ranges', near(calls, [0, n, 1, 12 * n, 3, 1]) && batch.triangles === n / 3 + 1 && batch.draws === 1);
  e.g.rigidMulti = null;
  draw(matrix(-8)); ok('a light sees a different patch', near(calls, [8 * n, n, 1]));
  e.setTransform(0, matrix(-4)); draw(M.id()); ok('a moving mesh reuses local boxes with its new matrix', near(calls, [4 * n, n, 1]));
  draw(matrix(20)); ok('a fully hidden mesh submits nothing', !calls.length);
  e.m = {}; e.lamps = [{ shadow: true, rgb: [1, 1, 1], type: 0, z: [0, 0, 1], b: 1 }];
  e.readyCopies = () => [c]; c.first = 0;
  Object.assign(e.g, { max: 1024, shadows: () => ({}), hold: () => ({}), use() {}, set() {} });
  for (const cull of [true, false]) {
    e.shadowKey = null; calls.length = 0;
    e.shadowMaps({ world: { shadowRadius: 1 }, camera: { position: [0, 0, 0] }, options: { cull } }, false);
    ok('shadow pass respects cull=' + cull, near(calls, cull ? [n * 4, n, 1] : [0, indices.length, 1]));
  }
  b.prim.pos.fill(0); b.prim.rev = (b.prim.rev || 0) + 1;
  draw(M.id()); ok('a geometry edit invalidates the cached boxes', !calls.length);
  ok('culling off uses the original draw path', !e.drawRigid(c, null));
}
{
  const scene = () => ({ materials: paint, meshes: [tri, tri], nodes: [{ mesh: 0 }, { t: [4, 1, 0], children: [2] }, { mesh: 1 }] });
  const a = await open(scene(), false), b = await open(scene(), false, []);
  const f = b.flat, stand = f.stand;
  let walks = 0;
  f.stand = function (...args) { walks++; return stand.apply(this, args); };
  for (const e of [a, b]) e.setTransform(0, M.trs([2, 3, 4], [0, 0, 0, 1], [2, 3, 1]));
  walks = 0;
  for (const e of [a, b]) e.updateMesh(0, { positions: [0, 0, 1, 1, 1, 0, 0, 3, 0] });
  ok('editing an independent mesh keeps its latest transform without walking the scene', !walks && near(a.flat.u, f.u) && near(a.flat.bounds.max, f.bounds.max), walks);
  for (const e of [a, b]) e.updateMesh(1, { positions: [0, 0, 2, 1, 2, 0, 0, 4, 0] });
  ok('a child mesh still follows its parent', walks === 1 && near(a.flat.u, f.u), walks);
  f.pose({ tracks: [] }, 0); walks = 0;
  f.again([f.items[0]]);
  ok('an animation still evaluates the scene', walks === 1);
}
{ // ---- found by itself
  const scene = () => ({ materials: paint, meshes: [ball(), tri, ball(2)], nodes: [...Array(40)].map((_, i) => node(i % 5 === 0 ? 1 : i % 7 === 3 ? 2 : 0)) }), keep = seed, a = await open(scene(), false); seed = keep; const b = await open(scene(), true);
  ok('nodes that show one mesh are found, and see-through ones are left out', b.flat.batches.length === 1 && b.flat.batches[0].n === a.flat.items.filter(i => i.material === 0).length && b.flat.batches[0].material === 0, b.flat.batches.map(x => x.n)); ok('their corners are not in the big list', b.flat.vertices < a.flat.vertices / 3, [a.flat.vertices, b.flat.vertices]);
  ok('facts count them all the same', a.info.triangles === b.info.triangles && a.info.vertices === b.info.vertices && b.info.batches === 1 && a.info.batches === 0, [b.info.triangles, b.info.copies]); ok('laid out for Rendered it is the same scene', soup(a) === soup(b)); ok('and the same size, though turned boxes are bigger', near(a.flat.bounds.min, b.flat.bounds.min) && near(a.flat.bounds.max, b.flat.bounds.max));
  let same = 0, hits = 0; for (let i = 0; i < 400; i++) { const o = [R() * 12 - 2, R() * 12 - 2, 30], d = [R() * .2 - .1, R() * .2 - .1, -1], p = a.ray(o, d), q = b.ray(o, d); if (p) hits++; if (!p === !q && (!p || p.node === q.node && p.triangle === q.triangle && Math.abs(p.distance - q.distance) < 1e-4 && near(p.normal, q.normal, 1e-3) && q.copy === undefined)) same++; } ok('a ray meets the same triangle of the same node', same === 400 && hits > 60, [same, hits]);
  a.setTransform(6, M.trs([20, 0, 0], [0, 0, 0, 1], [1, 1, 1])); b.setTransform(6, M.trs([20, 0, 0], [0, 0, 0, 1], [1, 1, 1])); ok('one can be moved', soup(a) === soup(b) && near(b.flat.bounds.max, a.flat.bounds.max)); b.setBatching(false); ok('and turned off again', b.flat.batches.length === 0 && soup(a) === soup(b));
}
{ // ---- any run of changes
  const a = await open({ materials: paint, meshes: [ball(), tri] }, false), b = await open({ materials: paint, meshes: [ball(), tri] }, true), both = f => { f(a); f(b); }; let wrong = 0, most = 0, group = 0; const alive = () => a.flat.model.nodes.map((n, i) => n.gone ? -1 : i).filter(i => i >= 0);
  for (let i = 0; i < 300; i++) { const N = alive(), n = N[R(N.length)], m = spot(), w = N.length < 4 ? 0 : R(9), k = R(2), p = R(3) ? null : n, v = !!R(3), list = [spot(), spot(), spot()]; if (w < 3) both(e => e.addNode({ mesh: k, parent: p, matrix: m })); else if (w === 3) { if (N.length > 12) both(e => e.removeNode(n)); } else if (w === 4) both(e => e.setVisible(n, v)); else if (w === 5) both(e => e.setTransforms([[n, m]])); else if (w === 6) both(e => e.useMaterial(k, R.last = (i % 3))); else if (w === 7) both(e => e.updateMesh(k, { positions: (e.flat.model.meshes[k].prims[0].from ? tri.positions : ball().positions).map(q => q * (1 + i % 3 / 9)) })); else if (a.flat.model.nodes[n].mesh >= 0) both(e => e.setCopies(n, v ? list : null));
    most = Math.max(most, b.flat.copied.copies); group = Math.max(group, b.flat.batches.length); if (soup(a) !== soup(b) || !near(a.flat.bounds.max, b.flat.bounds.max, 1e-3) || !near(a.flat.bounds.min, b.flat.bounds.min, 1e-3)) { wrong++; if (wrong < 3) console.log("   wrong after", i, w, soup(a) === soup(b), a.flat.bounds, b.flat.bounds, n); } } ok('three hundred changes leave the two scenes the same', !wrong, `${wrong} wrong, up to ${most} copies in ${group}`);
}
{ // ---- a node with copies
  const e = await open({ materials: paint, meshes: [{ ...ball(), matrix: M.trs([1, 0, 0], [0, 0, 0, 1], [1, 1, 1]) }] }), n = 1000, at = new Float32Array(n * 16); for (let i = 0; i < n; i++) at.set(M.trs([(i % 40) * 3, 0, Math.floor(i / 40) * -3], [0, 0, 0, 1], [1, 1, 1]), i * 16);
  e.setCopies('Ball', { matrices: at, tints: new Float32Array(n * 3).fill(.5) }); const b = e.flat.batches[0]; b.settle(); ok('a thousand places make one batch', e.flat.batches.length === 1 && b.n === n && e.info.copies === n && e.flat.vertices === 0 && near(e.flat.bounds.min, [0, -1, -73])); ok('every place is in the list once', new Set(b.slot).size === n && b.f[b.slot[41] * 14 + 3] === 4 && b.f[b.slot[41] * 14 + 11] === -3 && b.u[b.slot[41] * 14 + 12] === 0xff808080);
  e.camera = { position: [31, 0, 5], target: [31, 0, 0], fovY: .2 }; const h = e.pick(100, 50); ok('pick says which copy', h && h.node === 0 && h.copy === 10 && near(h.position, [31, 0, 1], .1), JSON.stringify(h));
  const c = e.view(e.camera, 400, 200), runs = b.runs(edgesOf(M.mul(c.P(), c.V))), drawn = runs.reduce((s, v, i) => s + (i & 1 ? v : 0), 0); ok('cells out of sight are left out', drawn >= 25 && drawn < n * .7, [drawn, runs.length / 2]); ok('and nothing in sight is', (() => { const see = edgesOf(M.mul(c.P(), c.V)); for (let i = 0; i < n; i++) if (see([...b.box.subarray(i * 6, i * 6 + 3)], [...b.box.subarray(i * 6 + 3, i * 6 + 6)])) { const s = b.slot[i]; let in1 = false; for (let r = 0; r < runs.length; r += 2) if (s >= runs[r] && s < runs[r] + runs[r + 1]) in1 = true; if (!in1) return false; } return true; })());
  e.updateCopies(0, 10, { matrices: M.trs([30, 50, 0], [0, 0, 0, 1], [2, 2, 2]), tints: [1, 0, 0] }); const due = b.settle(); ok('moving one sends one cell', due.length === 2 && due[1] - due[0] === CELL, due); ok('and it is there, in its new colour', near([b.f[b.slot[10] * 14 + 7]], [50]) && b.u[b.slot[10] * 14 + 12] === 0xff0000ff && near(e.flat.bounds.max, [119, 52, 2]) && (e.pick(100, 50) || {}).copy !== 10);
  e.setTransform(0, M.trs([0, 7, 0], [0, 0, 0, 1], [1, 1, 1])); ok('they go where their node goes', near(e.flat.bounds.min, [-1, 6, -73])); e.setVisible(0, false); b.settle(); ok('and are hidden with it', b.f.every((v, i) => i % 14 > 11 || v === 0) && e.pick(100, 50) === null && e.flat.laid().triangles === 0); e.setVisible(0, true); ok('and back', e.flat.laid().triangles === e.info.triangles); e.setCopies(0, null); ok('null puts the node back as it was', !e.flat.batches.length && e.info.triangles === e.flat.triangles);
  const k = e.addNode({ mesh: 0, copies: { matrices: [{ translation: [0, 0, 0] }, { translation: [5, 0, 0], scale: 2 }] } }); ok('a node can begin with copies', e.flat.model.nodes[k].copies.n === 2 && e.info.copies === 2); const p = await open({ materials: paint, meshes: [ball()], nodes: [{ mesh: 0, copies: { matrices: [spot(), spot()] } }] }); ok('and so can one in a scene that is opened', p.info.copies === 2);
  for (const [w, f] of Object.entries({ 'fifteen numbers': () => e.setCopies(0, new Array(15).fill(0)), 'tints for another number': () => e.setCopies(0, { matrices: [spot()], tints: [1, 1, 1, 1, 1] }), 'a node with nothing to copy': () => { const q = e.addNode({}); e.setCopies(q, [spot()]); }, 'one past the end': () => e.updateCopies(k, 2, spot()), 'no copies there': () => e.updateCopies(0, 0, spot()) })) { const m = says(f); ok(`refused: ${w}`, m, m); }
}
{ // ---- what it saves the page, with no card
  const scene = { materials: paint, meshes: [ball(0, 12)], nodes: [...Array(5000)].map(() => node(0)) }, time = async t => { const s = performance.now(), e = await open({ ...scene, nodes: scene.nodes.map(n => ({ ...n })) }, t), ms = performance.now() - s, q = performance.now(); e.setTransforms(scene.nodes.map((n, i) => [i, n.m])); return { ms, all: performance.now() - q, bytes: e.flat.buf.byteLength + e.flat.idx.byteLength + e.flat.batches.reduce((x, b) => x + b.n * 56, 0) }; }, a = await time(false), b = await time(true); ok('5,000 copies are quicker to open and to move', b.ms < a.ms && b.all < a.all, `open ${a.ms.toFixed(0)} -> ${b.ms.toFixed(0)} ms, move all ${a.all.toFixed(0)} -> ${b.all.toFixed(0)} ms, ${(a.bytes / 1e6).toFixed(0)} -> ${(b.bytes / 1e6).toFixed(1)} MB`);
}
{
  // The box can be rejected only if all eight corners lie beyond one
  // plane, including the near or far plane when the sides have padding.
  const bounds = [[-1, -2, -3], [3, 2, 1]];
  const keep = (m, pad) => {
    const planes = Array(6).fill(false);
    for (let mask = 0; mask < 8; mask++) {
      const x = bounds[mask & 1][0], y = bounds[(mask >> 1) & 1][1], z = bounds[mask >> 2][2];
      const row = i => x * m[i] + y * m[i + 4] + z * m[i + 8] + m[i + 12];
      for (let j = 0; j < 6; j++) {
        if (row(3) * (j < 4 ? 1 + pad : 1) + (j % 2 ? -1 : 1) * row(j >> 1) >= 0) planes[j] = true;
      }
    }
    return planes.every(Boolean);
  };
  let same = true;
  for (let i = 0; i < 128; i++) {
    const m = Array.from({ length: 16 }, (_, k) => Math.sin(i * 16 + k * k) * (k > 11 ? 10 : 1));
    const pad = i % 2 ? .002 : 0;
    if (keep(m, pad) !== edgesOf(m, pad)(...bounds)) same = false;
  }
  ok('camera and light clip planes match the eight corners', same);
}
{
  // Each rigid mesh has a matrix, tint and object ID. A changed member
  // must leave all neighbours alone, even when the scene is reordered.
  const seed = await open({ materials: paint, meshes: [ball(0, 54)], nodes: [{ mesh: 0 }] }, false, [0]);
  const Single = seed.flat.batches[0].constructor, box = { lo: [-1, -1, -1], hi: [1, 1, 1] };
  const batches = Array.from({ length: 18 }, (_, i) => {
    const b = new Single({ id: i }, [{ node: i, object: i, times: 1 }]);
    b.rigid = true;
    b.put(0, M.trs([i, 0, 0], [0, 0, 0, 1], [1, 1, 1]), box);
    return b;
  });
  let vao, target, uploads = 0;
  const freed = new Set, e = Object.create(Engine.prototype);
  const gl = {
    ARRAY_BUFFER: 1,
    createBuffer: () => ({}),
    bindBuffer(t, b) { if (t === 1) target = b; },
    bindVertexArray() {}, enableVertexAttribArray() {}, vertexAttribDivisor() {},
    vertexAttribPointer(i, ...a) { vao[i] = a.at(-1); },
    vertexAttribIPointer(i, ...a) { vao[i] = a.at(-1); },
    bufferData(t, data) { target.words = new Uint32Array(data.buffer || data).slice(); uploads++; }
  };
  const g = { hold: (kind, x) => x, free: (...items) => items.flat().forEach(x => freed.add(x)) };
  Object.assign(e, { flat: { batches }, g, gl, m: {}, shapeOf: p => p, layout() { return vao = {}; } });
  const correct = cards => cards.every(c => {
    const offset = c.vao[8] / 4;
    return c.vao[12] === c.vao[8] + 52 && c.b.u.every((word, j) => c.list.words[j + offset] === word);
  });
  const first = e.readyCopies();
  ok('rigid cards share one upload with independent transforms and IDs', uploads === 1 && correct(first));
  e.readyCopies();
  ok('a second pass needs no upload', uploads === 1);
  batches[12].put(0, M.id(), box);
  ok('one changed matrix preserves all rows', correct(e.readyCopies()) && uploads === 2);
  e.flat.batches = batches.slice().reverse();
  ok('regrouping frees the first buffer and repoints every card', correct(e.readyCopies()) && freed.has(first[0].list) && uploads === 3);
}
process.exit(bad ? 1 : 0);
