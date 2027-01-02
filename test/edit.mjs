// Checks, without a browser, for what an editor leans on: changing a mesh where it lies, moving and hiding nodes, finding what is under the pointer, and the overlay's list.
// The graphics card is a stand-in that writes down what it is sent.
import fs from 'fs'; import path from 'path'; const src = path.join(path.dirname(new URL(import.meta.url).pathname), '../src'), c = {}; new Function('globalThis', fs.readdirSync(src).filter(f => /^\d.*\.js$/.test(f)).sort().map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n') + ';globalThis.X={Engine,Flat,Overlay,readModel,buildTree,nearest,refit,treeCost,untrs,checkMesh,mergeOptions,DEFAULTS,M,V,STRIDE}')(c); const { Engine, Flat, Overlay, readModel, buildTree, nearest, refit, untrs, mergeOptions, DEFAULTS, M, V, STRIDE } = c.X;
let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, x); if (!v) bad++; }, near = (a, b, e = 1e-5) => a.length === b.length && Array.from(a).every((v, i) => Math.abs(v - b[i]) <= e), says = (f, code = 'unsupported') => { try { f(); return false; } catch (e) { return e.code === code && e.message; } };
let s = 7; const R = () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 1013904223 >>> 0) / 4294967296;
async function open(scene) {
  const e = Object.create(Engine.prototype), sent = [], gl = new Proxy({ isContextLost: () => false, bufferSubData: (k, at, d, from, n) => sent.push(['part', k, at, n]), bufferData: (k, d) => sent.push(['all', k, d.byteLength]) }, { get: (t, k) => t[k] ?? (typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? k : () => { }) });
  Object.assign(e, { flat: new Flat(await readModel(scene, {})), gl, g: { free() { }, held: new Map, bytes: 0 }, m: {}, canvas: { width: 400, height: 200, clientWidth: 200, clientHeight: 100 }, camera: { position: [0, 0, 5], target: [0, 0, 0], fovY: .8 }, options: mergeOptions(DEFAULTS, {}), mode: 'preview', ears: {}, later: [], geometry: 1, info: {}, sent }); e.fileLights(); return e;
}
const cube = (extra = {}) => { const P = [], N = [], I = []; for (let f = 0; f < 6; f++) { const a = f >> 1, g = f & 1 ? 1 : -1, b = (a + 1) % 3, d = (a + 2) % 3, at = P.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0], n = [0, 0, 0]; p[a] = g; n[a] = g; p[b] = u * g; p[d] = v; P.push(...p); N.push(...n); } I.push(at, at + 1, at + 2, at, at + 2, at + 3); } return { name: 'Cube', positions: new Float32Array(P), normals: new Float32Array(N), indices: new Uint32Array(I), ...extra }; };
const grid = (n, h = () => 0) => { const P = new Float32Array((n + 1) ** 2 * 3), I = new Uint32Array(n * n * 6); let k = 0; for (let j = 0, i = 0; j <= n; j++) for (let x = 0; x <= n; x++, i += 3) { P[i] = x / n * 2 - 1; P[i + 1] = 1 - j / n * 2; P[i + 2] = h(P[i], P[i + 1]); } for (let j = 0; j < n; j++) for (let x = 0; x < n; x++) { const a = j * (n + 1) + x; I.set([a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2], k); k += 6; } return { name: 'Grid', positions: P, normals: new Float32Array(P.length).map((_, i) => i % 3 === 2 ? 1 : 0), indices: I }; };
{
  const e = await open({ meshes: [cube(), cube(), cube(), cube()] });
  const uploads = ids => {
    e.sent.length = 0;
    e.movedNodes(ids, true);
    return e.sent.filter(row => row[1] === 'ARRAY_BUFFER').map(row => [row[2] / (4 * STRIDE), row[3] / STRIDE]);
  };
  const check = (name, ids, expected) => {
    const got = uploads(ids);
    ok(name, JSON.stringify(got) === JSON.stringify(expected), JSON.stringify(got));
  };
  check('adjacent poses share an upload', [1, 2, 3], [[24, 72]]);
  check('pose uploads skip untouched vertices', [3, 0, 1], [[0, 48], [72, 24]]);
  check('one pose still sends its own vertices', [2], [[48, 24]]);
}
const place = (e, i) => Array.from(e.flat.f.subarray(i * STRIDE, i * STRIDE + 3));
// two engines hold the same model if every word of every corner agrees
const alike = (a, b) => a.flat.idx.length === b.flat.idx.length && a.flat.u.length === b.flat.u.length && a.flat.idx.every((v, i) => v === b.flat.idx[i]) && a.flat.f.every((v, i) => { const w = i % STRIDE; if (w === 3 || w === 6) { const p = a.flat.u[i], q = b.flat.u[i]; return [0, 16].every(k => { const d = Math.abs((p >>> k & 65535) - (q >>> k & 65535)); return Math.min(d, 65536 - d) <= 4; }); } return a.flat.u[i] === b.flat.u[i] || Math.abs(v - b.flat.f[i]) < 1e-6; });
{
  const mesh = cube(), e = await open({ meshes: [cube({name:'Other'}), mesh] });
  const change = { positions: mesh.positions.slice(12,24), normals: mesh.normals.slice(12,24), indices: [4,5,7,5,6,7], range: {start:4,count:4,indexStart:6} };
  const original=e.flat.model.meshes[1].prims[0].idx, before=original.slice();
  e.sent.length=0; e.updateMesh(1,change);
  ok('the first partial edit protects the original triangle order',near(original,before)&&original!==e.flat.model.meshes[1].prims[0].idx);
  const expected=cube(); expected.indices.set(change.indices,6);
  const fresh=await open({ meshes: [cube({name:'Other'}), expected] });
  ok('partial triangle update matches fresh geometry',alike(e,fresh));
  ok('partial update sends only the changed order and corners',e.sent.length===2&&e.sent[0][3]===6&&e.sent[1][3]===4*STRIDE,JSON.stringify(e.sent));
  const replacement=cube(), input=replacement.indices.slice();
  e.updateMesh(1,{positions:replacement.positions,normals:replacement.normals,indices:replacement.indices});
  const owned=e.flat.model.meshes[1].prims[0].idx;
  e.updateMesh(1,change);
  ok('a partial edit reuses the replacement order and leaves the input alone',owned===e.flat.model.meshes[1].prims[0].idx&&near(input,replacement.indices)&&alike(e,fresh));
  for(const indexStart of [-3,1,33,undefined]){
    let refused=false;try{e.updateMesh(1,{...change,range:{...change.range,indexStart}});}catch{refused=true;}
    ok('partial update rejects invalid index start '+indexStart,refused&&alike(e,fresh));
  }
}
{
  const mesh = cube(), e = await open({meshes:[mesh],nodes:[{mesh:0},{mesh:0,s:[-1,1,1]},{mesh:0}]});
  const p = e.flat.model.meshes[0].prims[0];
  const change = (indices,indexStart) => e.updateMesh(0,{positions:mesh.positions.slice(0,12),normals:mesh.normals.slice(0,12),indices,range:{start:0,count:4,indexStart}});
  e.setVisible(2,false);
  change([0,1,3,1,2,3],0);
  const slots = e.flat.items;
  const range = (it,start) => Array.from(e.flat.idx.slice(it.i+start,it.i+start+6),v=>v-it.v);
  ok('the same partial order works for regular, reflected and hidden copies',near(range(slots[0],0),[0,1,3,1,2,3]) && near(range(slots[1],0),[0,3,1,1,3,2]) && near(range(slots[2],0),[0,0,0,0,0,0]));
  const wanted = p.idx.slice(0,6);
  change(p.idx.subarray(0,6),3);
  ok('a triangle range can overlap its own source',near(range(slots[0],3),wanted) && near(range(slots[1],3),[0,3,1,1,3,2]));
  e.setVisible(2,true);
  ok('the hidden copy has the new order when shown',near(range(slots[2],3),wanted));
}
{
  const shape=grid(190), e=await open({meshes:[shape]});
  const set=(start,z)=>e.updateMesh(0,{positions:[0,0,z],normals:[0,0,1],range:{start,count:1}});
  const item = e.flat.items[0];
  ok('a small idle batch leaves a partial scan', !e.flat.prepareBounds(item, 1) && !item.blocks);
  set(1023,20);set(1024,15);set(36000,-8);set(1023,0);
  ok('partial bounds shrink across block edges',e.flat.bounds.max[2]===15&&e.flat.bounds.min[2]===-8);
  e.updateMesh(0,{positions:grid(190,()=>3).positions});
  ok('a full edit invalidates previous bounds',!item.blocks && !item.pendingBounds);
  ok('idle batches finish without an edit',!e.flat.prepareBounds(item, 2) && e.flat.prepareBounds(item, 100) && !!item.blocks);
  set(1024,1);set(36000,2);
  ok('full update clears cached bounds',e.flat.bounds.max[2]===3&&e.flat.bounds.min[2]===1);
}
{
  // Different offsets, a mirrored transform and an incomplete last block.
  const mesh = grid(184), e = await open({ meshes: [cube(),mesh] }), n = mesh.positions.length / 3;
  const item = e.flat.items.find(it => it.prim === e.flat.model.meshes[1].prims[0]);
  const matches = () => {
    const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
    for (let i=0;i<n;i++) for (let k=0;k<3;k++) {
      const value=e.flat.f[(item.v+i)*STRIDE+k];
      lo[k]=Math.min(lo[k],value); hi[k]=Math.max(hi[k],value);
    }
    return near(item.lo,lo) && near(item.hi,hi);
  };
  const move = (start,positions) => e.updateMesh(1,{range:{start,count:positions.length/3},positions,normals:positions.map((_,i)=>+(i%3===2))});
  move(n-1,[20,-30,40]); move(1023,[-5,60,-70, 4,8,-10]);
  ok('all axes match a full scan after changing the last and adjacent blocks',item.v>0 && matches());
  item.blocks = null;
  e.flat.prepareBounds(item, 3);
  e.setTransform(item.node,M.trs([7,-2,1],[0,0,0,1],[-2,.25,3]));
  move(n-1,[0,0,0]); move(1023,[0,0,0, 0,0,0]);
  ok('a new pose and shrinking edits leave no stale block extrema',matches());
}
{
  const e=await open({meshes:[cube()]}),shape=grid(4);
  const uv=new Float32Array(50).fill(.125),uv1=new Float32Array(50).fill(.75);
  e.updateMesh(0,{...shape,uvs:uv,uvs1:uv1,normals:new Float32Array(75).fill(1)});
  const read=k=>[4,5,8,9].map(j=>e.flat.f[k*STRIDE+j]);
  ok('both texture sets follow a new topology',near(read(12),[.125,.125,.75,.75]));
  e.updateMesh(0,{range:{start:12,count:1},uvs1:[.25,.5]});
  ok('paint UV edit leaves the material and neighbouring vertices alone',near(read(12),[.125,.125,.25,.5])&&near(read(13),[.125,.125,.75,.75]));
  ok('bad second texture coordinates are refused',says(()=>e.updateMesh(0,{uvs1:[1]})));
}
{
  const e=await open({meshes:[cube()]});
  e.layers=new Map(); e.dots=new Map(); e.m.worn=new Set();
  const tex={offset:[0,0],scale:[1,1],rotation:0,wrapS:0,wrapT:0};
  const row=(uv,frames)=>e.rowOf({...e.flat.materials[0],frames,tex:{colour:{...tex,uv},occlusion:{...tex,uv:1}}},0);
  ok('paint can use a second layout independently of occlusion',row(1)[30]===-1&&row(1)[46]===1&&row(0)[30]===0);
  ok('frame columns still take precedence on animated sheets',row(0,{columns:4,rows:3})[30]===4);
}
{ // ---- finding a triangle
  const n = 4000, P = new Float32Array(n * 9), I = new Uint32Array(n * 3).map((_, i) => i), shake = () => { for (let i = 0; i < n; i++) { const m = [R(), R(), R()]; for (let k = 0; k < 9; k++) P[i * 9 + k] = m[k % 3] + (R() - .5) * .08; } }, slow = (o, d) => { let b = null; for (let t = 0; t < n; t++) { const p = k => Array.from(P.subarray(t * 9 + k * 3, t * 9 + k * 3 + 3)), a = p(0), e = V.sub(p(1), a), f = V.sub(p(2), a), h = V.cross(d, f), g = V.dot(e, h); if (!g) continue; const q = V.sub(o, a), u = V.dot(q, h) / g, r = V.cross(q, e), v = V.dot(d, r) / g, x = V.dot(f, r) / g; if (u >= 0 && v >= 0 && u + v <= 1 && x > 0 && (!b || x < b.t)) b = { t: x, triangle: t }; } return b; }, check = T => { let wrong = 0, met = 0; for (let i = 0; i < 300; i++) { const o = [R() * 3 - 1, R() * 3 - 1, -2], d = i % 3 ? V.norm(V.sub([R(), R(), R()], o)) : [0, 0, 1], a = slow(o, d), b = nearest(T, P, 3, I, o, d, 0, 1e30); if (a) met++; if (!a !== !b || a && (a.triangle !== b.triangle || Math.abs(a.t - b.t) > 1e-9)) wrong++; } return [!wrong && met > 50, `${met} of 300 rays met something`]; };
  shake(); const T = buildTree(P, 3, I, 32); ok('a ray finds the same triangle as trying them all', ...check(T)); shake(); refit(T, P, 3, I); ok('and still does when every corner has moved and the tree was only kept in step', ...check(T));
}
{ // ---- pick, project, unproject
  const e = await open({ meshes: [cube(), cube({ name: 'Far', matrix: M.trs([0, 0, -6], [0, 0, 0, 1], [3, 3, 3]) })] }), h = e.pick(100, 50); ok('the middle of the view is the front of the cube', h && h.node === 0 && h.mesh === 0 && near(h.position, [0, 0, 1]) && near(h.normal, [0, 0, 1]) && Math.abs(h.distance - 4) < 1e-5, JSON.stringify(h)); const t = e.flat.model.meshes[0].prims[0]; ok('the triangle is numbered as the mesh numbers it', [0, 1, 2].every(k => t.pos[t.idx[h.triangle * 3 + k] * 3 + 2] === 1)); ok('beside everything there is nothing', e.pick(1, 1) === null);
  e.setVisible('Cube', false); const f = e.pick(100, 50); ok('what is hidden cannot be picked, and the thing behind it can', f && f.node === 1 && near(f.position, [0, 0, -3])); e.setVisible(0, true); ok('and back again', e.pick(100, 50).node === 0);
  e.setTransform(0, M.trs([0, 0, 1], [0, 0, 0, 1], [-1, 2, 1])); const g = e.pick(100, 50); ok('a mirrored, stretched node still faces out', near(g.position, [0, 0, 2]) && near(g.normal, [0, 0, 1])); e.setTransform(0, { rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] }); ok('a turn alone keeps the place and size', near(e.pick(100, 50).position, [0, 0, 2]) && e.flat.bounds.max[1] === 3);
  let worst = 0; for (const cam of [{ position: [3, 2, 5], target: [0, .4, 0], fovY: .7 }, { position: [3, 2, 5], target: [0, .4, 0], projection: 'orthographic', orthoHeight: 7 }, { position: [3, 2, 5], target: [0, .4, 0], lens: 50, sensor: 36, shiftX: .1 }]) for (const mode of ['preview', 'stylised']) { e.camera = cam; e.mode = mode; for (const [x, y] of [[100, 50], [61, 33], [140, 71]]) { const r = e.unproject(x, y), q = e.project(V.add(r.origin, V.mul(r.direction, 6))); worst = Math.max(worst, Math.abs(q.x - x), Math.abs(q.y - y)); } } ok('project undoes unproject, for every kind of camera', worst < 1e-6, worst); e.mode = 'preview'; e.camera = { position: [0, 0, 5], target: [0, 0, 0], fovY: .8 }; ok('a place behind the camera is not seen', !e.project([0, 0, 9]).seen && e.project([0, 0, 0]).seen);
}
{ // ---- speed: a figure to look at, with a loose limit
  const wave = (x, y) => Math.sin(x * 9) * Math.cos(y * 7) * .1, e = await open({ meshes: [grid(316, wave)] }); let t = performance.now(); e.pick(100, 50); const first = performance.now() - t; t = performance.now(); for (let i = 0; i < 500; i++) e.pick(60 + i % 80, 20 + i % 60); const later = (performance.now() - t) / 500; ok('200,000 triangles are picked in well under 5 ms after the first time', later < 5, `first ${first.toFixed(0)} ms, then ${later.toFixed(3)} ms`);
  const P = grid(316, (x, y) => wave(x, y) + .2).positions, N = e.flat.model.meshes[0].prims[0].nrm.slice(); t = performance.now(); e.updateMesh(0, { positions: P, normals: N }); const all = performance.now() - t; t = performance.now(); e.updateMesh(0, { positions: P }); const shade = performance.now() - t; t = performance.now(); e.updateMesh(0, { positions: P }); const again = performance.now() - t; t = performance.now(); e.updateMesh(0, { positions: P.subarray(3000 * 3, 3500 * 3), range: { start: 3000, count: 500 } }); const some = performance.now() - t; t = performance.now(); const h = e.pick(100, 50); ok('and after an edit the tree is kept in step', h && near([h.position[2]], [wave(...h.position) + .2], 1e-3), `edit ${all.toFixed(0)} ms, with normals to work out ${shade.toFixed(0)} then ${again.toFixed(0)} ms, 500 corners ${some.toFixed(1)} ms, next pick ${(performance.now() - t).toFixed(0)} ms`);
}
{ // ---- updateMesh gives what opening the new shape would
  const n = 12, flatGrid = grid(n), hill = grid(n, (x, y) => Math.exp(-4 * (x * x + y * y)) * .7), bare = g => ({ ...g, normals: undefined }), a = await open({ meshes: [cube(), flatGrid] }), at = 24;
  a.sent.length = 0; a.updateMesh('Grid', { positions: hill.positions }); ok('same size: one part sent, nothing made again', a.sent.length === 1 && a.sent[0][0] === 'part' && a.sent[0][2] === at * 48 && a.sent[0][3] === 169 * STRIDE, JSON.stringify(a.sent)); ok('corners and bounds follow', near(place(a, at + 84), [0, 0, .7]) && a.geometry === 2 && a.info.bounds.max[2] === 1);
  const b = await open({ meshes: [cube(), { ...hill, normals: a.flat.model.meshes[1].prims[0].nrm.slice() }] }); ok('the same as opening it', alike(a, b));
  const c1 = await open({ meshes: [cube(), flatGrid] }); c1.sent.length = 0; for (const start of [0, 39, 78, 117]) c1.updateMesh('Grid', { positions: hill.positions.subarray(start * 3, (start + 39) * 3), range: { start, count: 39 } }); c1.updateMesh('Grid', { positions: hill.positions.subarray(156 * 3), range: { start: 156, count: 13 } }); ok('a piece at a time ends in the same place, shading and all', alike(a, c1)); ok('and only the corners touched, and those they shade, are sent', c1.sent[1][3] === (39 + 26) * STRIDE, c1.sent.map(x => x[3] / STRIDE).join());
  const d = await open({ meshes: [cube(), bare(flatGrid)] }), f = await open({ meshes: [cube(), bare(hill)] }), g = await open({ meshes: [cube(), bare(flatGrid)] }); d.updateMesh(1, { positions: hill.positions }); ok("a file with no normals keeps its own numbering, and its sharp edges by the engine's rule", alike(d, f)); for (let start = 0; start < 169; start += 13) g.updateMesh(1, { positions: hill.positions.subarray(start * 3, (start + 13) * 3), range: { start, count: 13 } }); ok('a piece at a time too', alike(g, f));
  const k = await open({ meshes: [cube()] }), P = cube().positions.map(v => v * 2); k.updateMesh(0, { positions: P }); ok('hard edges stay hard', near(k.flat.model.meshes[0].prims[0].nrm, cube().normals));
  const tint = new Float32Array(24 * 3).fill(.5); k.updateMesh(0, { colours: tint }); ok('colours alone, three numbers each', k.flat.u[7] === 0xff808080 && k.flat.u[23 * STRIDE + 7] === 0xff808080); k.updateMesh(0, { colours: [1, 0, 0, 1], range: { start: 2, count: 1 } }); ok('or one corner', k.flat.u[2 * STRIDE + 7] === 0xff0000ff && k.flat.u[3 * STRIDE + 7] === 0xff808080);
}
{
  const e = await open({ meshes: [cube()] }), mesh = cube(), p = e.flat.model.meshes[0].prims[0];
  const rgb = new Float32Array(24 * 3).fill(.25);
  e.updateMesh(0, { positions:mesh.positions, normals:mesh.normals, indices:mesh.indices, colours:rgb });
  rgb.fill(0);
  ok('an RGB replacement owns its colours and supplies opaque alpha', p.col.every((v,i) => v === (i%4 === 3 ? 1 : .25)));
  const rgba = new Float32Array(24 * 4).fill(.5);
  e.updateMesh(0, { indices:mesh.indices, normals:mesh.normals, colours:rgba });
  rgba.fill(0);
  ok('an RGBA replacement owns its colours and keeps alpha',p.col.every(v => v === .5));
  e.updateMesh(0, { colours:[1,0,0,0,1,0], range:{ start:7, count:2 } });
  ok('partial RGB sets just the requested alpha and leaves both neighbours alone',near(p.col.slice(24,40),[.5,.5,.5,.5,1,0,0,1,0,1,0,1,.5,.5,.5,.5]));
  const source = p.col.subarray(28,34), copy = source.slice();
  e.updateMesh(0, { colours:source, range:{ start:7, count:2 } });
  ok('overlapping RGB input is read before expansion',near(p.col.slice(28,36),[...copy.slice(0,3),1,...copy.slice(3),1]));
}
{ // ---- a different number of corners
  const small = grid(4), big = grid(9, (x, y) => x * y), a = await open({ meshes: [small, cube()] }), b = await open({ meshes: [big, cube()] }); a.sent.length = 0; a.updateMesh(0, big); ok('growing makes the same as opening it', alike(a, b) && a.info.triangles === 162 + 12); ok('and the buffers are made again', a.sent.map(x => x[0]).join() === 'all,all'); a.updateMesh(0, small); ok('shrinking too', alike(a, await open({ meshes: [small, cube()] }))); const h = a.pick(100, 50); ok('the other mesh is still where it was', h.mesh === 1 && near(h.position, [0, 0, 1]));
  const free = new Float32Array([0, 0, 2, 1, 0, 2, 0, 1, 2]); a.updateMesh(0, { positions: free }); ok('no indices: corners in threes', a.info.triangles === 13); const mine = small.positions.slice(), q = await open({ meshes: [{ ...small, positions: mine }] }); q.updateMesh(0, { positions: [5, 5, 5], range: { start: 0, count: 1 } }); ok("the caller's own lists are left alone", mine[0] === small.positions[0] && place(q, 0)[0] === 5);
  // one mesh on two nodes
  const two = { meshes: [cube()], nodes: [{ name: 'A', mesh: 0 }, { name: 'Arm', children: [2], t: [3, 0, 0] }, { name: 'B', mesh: 0, t: [0, 1, 0] }] }, w = await open(two); w.updateMesh(0, { positions: cube().positions.map(v => v * .5) }); ok('every node that shows a mesh gets the change', near(place(w, 0), [-.5, .5, -.5]) && near(place(w, 24), [2.5, 1.5, -.5])); w.setTransform('Arm', { translation: [-3, 0, 0] }); ok('moving a node takes its children along', near(place(w, 24), [-3.5, 1.5, -.5]) && w.info.bounds.min[0] === -3.5); w.setVisible('Arm', false); ok('hiding does as well', w.flat.items[1].hidden && !w.flat.items[0].hidden && w.flat.idx.subarray(36).every(v => v === 24)); w.updateMesh(0, grid(3)); w.setVisible('Arm', true); ok('a mesh changed while hidden comes back right', w.flat.idx[54] === 16 && near(place(w, 16), [-4, 2, 0])); }
{ // ---- a mistake says so, and changes nothing
  const e = await open({ meshes: [cube()] }), was = e.flat.u.slice(), P = cube().positions, tries = { 'no such mesh': () => e.updateMesh('Ball', { positions: P }), 'nothing given': () => e.updateMesh(0, {}), 'half a corner': () => e.updateMesh(0, { positions: [1, 2] }), 'not a number': () => e.updateMesh(0, { positions: P.map((v, i) => i === 5 ? NaN : v) }), 'normals too short': () => e.updateMesh(0, { positions: P, normals: [0, 0, 1] }), 'range too long': () => e.updateMesh(0, { positions: P, range: { start: 1, count: 24 } }), 'range and list differ': () => e.updateMesh(0, { positions: P, range: { start: 0, count: 2 } }), 'indices with a range': () => e.updateMesh(0, { indices: [0, 1, 2], range: { start: 0, count: 1 } }), 'index past the end': () => e.updateMesh(0, { indices: [0, 1, 24] }), 'empty': () => e.updateMesh(0, { positions: [] }), 'corners change, no indices': () => e.updateMesh(0, { positions: [0, 0, 0, 1, 1, 1] }), 'no such part': () => e.updateMesh(0, { positions: P, part: 1 }), 'no such node': () => e.setTransform('Ball', M.id()), 'short matrix': () => e.setTransform(0, [1, 2, 3]), 'no turn at all': () => e.setTransform(0, { rotation: [0, 0, 0, 0] }), 'empty place': () => e.setTransform(0, {}) };
  for (const k in tries) { const m = says(tries[k]); ok(`refused: ${k}`, m && e.geometry === 1 && e.flat.u.every((v, i) => v === was[i]), m); } e.flat = null; ok('no model open', says(() => e.updateMesh(0, { positions: P }), 'bad-file') && e.pick(1, 1) === null && e.project([0, 0, 0]).seen);
}
{ // ---- while a finished picture is being drawn
  const e = await open({ meshes: [cube()] }), P = cube().positions.map(v => v * 3); e.busy = true; e.updateMesh(0, { positions: P }); P.fill(0); e.setVisible(0, false); ok('edits wait', e.geometry === 1 && !e.flat.items[0].hidden); e.busy = false; e.catchUp(); ok('and are taken in order, as they were given', e.flat.f[0] === -3 && e.flat.items[0].hidden && !e.later.length);
}
{ // A range can be valid when queued and outside the mesh by the time it runs.
  const e = await open({ meshes: [cube()] }), errors = [];
  e.emit = (event, error) => { if (event === 'error') errors.push(error.message); };
  e.busy = true;
  e.updateMesh(0, { positions: [0,0,0, 1,0,0, 0,1,0], normals: [0,0,1, 0,0,1, 0,0,1], indices: [0,1,2] });
  e.updateMesh(0, { range: { start: 4, count: 1 }, positions: [3,4,5] });
  e.busy = false; e.catchUp();
  ok('queued ranges are checked again on the resized mesh', errors.length === 1 && /outside the mesh/.test(errors[0]) && e.flat.idx.length === 3, errors);
  ok('non-finite whole positions are still refused', says(() => e.updateMesh(0, { positions: [0,0,0, 1,0,0, 0,1,NaN] })));
}
{ // ---- places taken apart
  let worst = 0; for (let i = 0; i < 200; i++) { const q = V.norm([R() - .5, R() - .5, R() - .5]).map(v => v * Math.sin(i)).concat(Math.cos(i)), m = M.trs([R(), R(), R()], q, [R() + .1, R() + .1, (R() + .1) * (i % 2 ? 1 : -1)]), k = untrs(m), b = M.trs(k.t, k.r, k.s); worst = Math.max(worst, ...m.map((v, j) => Math.abs(v - b[j]))); } ok('a matrix comes apart into move, turn and size', worst < 1e-9, worst);
}
{ // ---- the overlay's list
  let told = 0; const o = new Overlay(() => told++); o.set('edge', { lines: [0, 0, 0, 1, 1, 1], colour: [1, .5, 0, 1] }).set('dots', { points: new Float32Array(9), depth: 'always', size: 8 }); ok('things are kept under their names, in order', o.ids.join() === 'edge,dots' && told === 2 && o.version === 2); const mine = new Float32Array(6); o.set('edge', { lines: mine }); mine[0] = 9; const it = o.items.get('edge'); ok('setting again replaces it where it stood, with a copy', o.ids.join() === 'edge,dots' && it.lines[0] === 0 && String(it.colour) === '1,1,1,1' && it.depth === 'test'); const card = it.card = { g: 1, held: [] }; o.set('edge', { triangles: new Float32Array(9) }); ok('what the card held is used again', o.items.get('edge').card === card && !o.old.length); ok('remove says if there was anything', o.remove('edge') && !o.remove('edge') && o.ids.join() === 'dots' && o.old[0] === card); told = 0; o.clear(); o.clear(); ok('clear, once', !o.ids.length && told === 1);
  for (const [k, d] of Object.entries({ 'half a line': { lines: [0, 0, 0] }, 'a bad depth': { points: [0, 0, 0], depth: 'front' }, 'no width': { lines: new Float32Array(6), width: 0 }, 'a short matrix': { points: [0, 0, 0], matrix: [1] }, 'not a number': { points: [0, NaN, 0] }, 'a short colour': { points: [0, 0, 0], colour: [1] }, 'nothing': null })) ok(`refused: ${k}`, says(() => o.set('x', d)) && !o.ids.length);
}
{
  const crop = Engine.prototype.cropOutlines, eye = () => ({ w: 1200, h: 600, VP: M.id() }), e = eye();
  const box = { x0: 680, x1: 780, y0: 220, y1: 300, pad: 6 }, view = { outlineArea: () => [box] };
  const [x, y, w, h] = crop.call(view, e, []);
  ok('a small outline keeps the same pixel positions', w === 400 && h === 300 && Math.abs(x + (1 + e.VP[12]) * w / 2 - 600) < .001 && Math.abs(y + (1 + e.VP[13]) * h / 2 - 300) < .001 && e.VP[0] === 3 && e.VP[5] === 2);
  box.x0 = 0; box.x1 = 100; ok('at the screen edge', crop.call(view, eye(), [])[0] === 0);
  box.x1 = 395; const full = eye(); ok('both passes must fit or the whole layer stays', !crop.call(view, full, []) && full.w === 1200 && full.h === 600);
  ok('no visible nodes', !crop.call({ outlineArea: () => [] }, eye(), []));
}
{
  const mesh = cube(), e = await open({ meshes: [mesh] }), ref = await open({ meshes: [cube()] });
  const runs = [1, 19].map(start => ({ range: { start, count: 2 }, positions: [start, 2, 3, 4, 5, 6], normals: [0, 1, 0, 0, 0, 1], colours: [1, 0, 0, 0, 1, 0] }));
  for (const last of [runs[0], { ...runs[1], positions: [NaN] }, { ...runs[1], range: { start: 23, count: 2 } }]) {
    let rejected = false;
    try { e.updateMeshRuns(0, [runs[0], last]); } catch { rejected = true; }
    ok('a bad later patch leaves the first untouched', rejected && alike(e, ref));
  }
  let poses = 0;
  const again = e.flat.again.bind(e.flat);
  e.flat.again = (...args) => { poses++; return again(...args); };
  for (const run of runs) ref.updateMesh(0, run);
  e.busy = true;
  e.updateMeshRuns(0, runs);
  runs[0].positions.fill(0); runs[1].range.start = 0;
  e.busy = false;
  e.later.shift()();
  ok('separated patches share one pose and retain queued data', poses === 1 && alike(e, ref));
  ok('separated patches match the bounds of individual edits', near(e.flat.bounds.min, ref.flat.bounds.min) && near(e.flat.bounds.max, ref.flat.bounds.max));
}
{
  const e = await open({ materials: [{}], meshes: [{ ...cube(), material: 0 }] });
  const info = [1, 2, 0, 1/24], pixels = new Uint8Array(256 * 256 * 4);
  for (const args of [[[1, 2, -1, 1], pixels], [[1, 2, 0, 0], pixels], [info, pixels.subarray(1)], [info, pixels, Infinity], [info, pixels, 0, NaN], [info, pixels, 0, -1], [info, pixels, 0, 1.1]]) {
    let rejected = false;
    try { e.updateSurfaceRelief(...args); } catch { rejected = true; }
    ok('bad surface relief is refused', rejected && !e.m.contactInfo);
  }
  let first;
  e.g.tex2 = (...args) => { first = args[5][0]; return {}; };
  e.busy = true;
  pixels[0] = 42;
  e.updateSurfaceRelief(info, pixels, 1, .75);
  pixels[0] = 0; info[0] = 7;
  e.busy = false;
  e.later.shift()();
  const tex = e.m.contactTex;
  ok('queued relief owns its map and centre', first === 42 && e.m.contactInfo[0] === 1 && e.m.meadow === .75);
  e.updateSurfaceRelief(info, pixels, 2);
  ok('contact updates reuse the texture', tex && tex === e.m.contactTex && e.m.groundGrain === 2 && e.m.meadow === 0);
  e.updateSurfaceRelief(info, pixels, 1, 1);
  e.updateSurfaceRelief(null);
  ok('clearing relief also disables grain and meadow', !e.m.contactInfo && !e.m.groundGrain && !e.m.meadow);
}
process.exit(bad ? 1 : 0);
