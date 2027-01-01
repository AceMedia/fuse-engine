import assert from 'node:assert/strict';
import { create } from '../dist/fuse-terrain.mjs';
const eye = [0, 5001, 0], pixels = 900;
const sphere = create({ seed: 49 }, { round: true, radius: 5000 });
const near = sphere.patches({ eye, pixels });
const far = sphere.patches({ eye: [0, 200000, 0], pixels });
console.log('near', near.draw.length, 'finest', Math.min(...near.draw.map(t => t.cell)), 'far', far.draw.length);
assert.equal(far.draw.length, 6);
assert.ok(near.draw.length * 2304 < 300000);
assert.ok(Math.min(...near.draw.map(t => t.cell)) <= .5);
for (let f = 0; f < 6; f++) assert.equal(near.draw.filter(t => t.face === f).reduce((s,t) => s + 4 ** -t.level, 0), 1);
const waiting = sphere.patches({ eye, pixels, ready: t => t.x || t.y });
assert.equal(waiting.draw.length, 6);
assert.ok(waiting.pending.length > 0);
const point = (m,i) => m.origin.map((v,k) => v + m.positions[i * 3 + k]);
for (const round of [false,true]) {
  const world = round ? sphere : create({seed: 52}, {half:[5000,2500], up:[0,-1], centre:[1e8,2e8,3e8]});
  const make = (x,level=1) => world.patch({face:0,x,y:0,level},{skirt:false});
  const a = make(0), b = make(1), child = make(0,2);
  assert.equal(a.indices.length, 6144);
  for (let j=0;j<33;j++) assert.ok(point(a,j*33+32).every((v,k) => Math.abs(v-point(b,j*33)[k]) < .001));
  for (let i=0;i<17;i++) assert.equal(a.heights[i],child.heights[i*2]);
  const drawn = world.patch(a);
  assert.equal(drawn.indices.length,6912);
  assert.ok(drawn.indices.every(i => i < drawn.heights.length));
  assert.deepEqual(drawn.positions.slice(0,a.positions.length),Float32Array.from(a.positions));
  if (!round) assert.ok(a.normals.every((v,k) => k%3 || v<0));
  assert.throws(() => make(-1), RangeError);
}
console.log('patches passed');
// Match all twelve cube edges, including corners shared by three faces.
const edges = new Map();
for (const root of far.draw) {
  const mesh = sphere.patch(root,{skirt:false});
  for (let j=0;j<=32;j++) for (let i=0;i<=32;i++) {
    if (i && j && i<32 && j<32) continue;
    const k = j*33+i, pos = point(mesh,k), id = [...edges.keys()].find(p => Math.hypot(...p.map((v,c) => v-pos[c])) < .001) || pos;
    const samples = edges.get(id) || [];
    samples.push({ h: mesh.heights[k], normal: mesh.normals.slice(k*3,k*3+3) });
    edges.set(id,samples);
  }
}
assert.equal(edges.size,12*31+8);
for (const samples of edges.values()) {
  assert.ok(samples.length===2 || samples.length===3);
  for (const s of samples) { assert.equal(s.h,samples[0].h); assert.deepEqual(s.normal,samples[0].normal); }
}
const flat = create({}, {half:[5000,5000]});
const close = flat.patches({eye:[0,1,0], pixels});
assert.ok(close.draw.length <= 128 && close.draw.length > 1);
assert.deepEqual(flat.patches({eye:[0,1,0],pixels,previous:close.split}).draw.map(t=>t.key),close.draw.map(t=>t.key));
assert.throws(()=>flat.patches({eye:[NaN,0,0],pixels}),RangeError);
console.log('cube joins and flat coverage passed');
// Water uses the same sample directions and the same height field as the land.
for (const round of [false,true]) {
 const centre=[1e8,-3e8,4e8], shape={centre,round,radius:5000,half:[5000,2500],up:[2,-1]};
 const tile={face:0,level:0,x:0,y:0};
 for (const preset of ['earth','lava','ice']) {
  const world=create({preset,sea:.8},shape),land=world.patch(tile,{water:true}),sea=land.water;
  assert.equal(sea.glows,preset==='lava');
  assert.equal(sea.count,1089);
  for (let i=0;i<sea.count;i++) {
   const q=land.origin.map((v,k)=>v+sea.positions[3*i+k]-centre[k]);
   assert.ok(Math.abs(round?Math.hypot(...q)-5000:q[2])<.001);
   for(let k=0;k<3;k++)assert.ok(Math.abs(land.positions[3*i+k]-sea.positions[3*i+k]-land.heights[i]*sea.normals[3*i+k])<.001);
  }
 }
 assert.equal(create({sea:0},shape).patch(tile,{water:true}).water,undefined);
}
console.log('water matches land on spheres and reversed flat surfaces');

// Exercise the real camera with scene bounds and no WebGL context.
import fs from 'node:fs';
const bundle=fs.readFileSync(new URL('../dist/fuse-engine.mjs',import.meta.url),'utf8');
const view=new Function(bundle.slice(0,bundle.lastIndexOf('export { FuseEngine'))+';return Engine.prototype.view;')();
const camera=(settings={},traced=false)=>view.call({flat:{bounds:{centre:[0,0,0],radius:5000}}},{position:[0,0,5004],target:[0,0,5000],...settings},800,600,null,traced);
const cap={maxAutoNear:.1};
assert.ok(camera().near>5);
assert.equal(camera(cap).near,.1);
assert.equal(camera({...cap,near:.25}).near,.25);
assert.equal(camera(cap,true).near,camera({},true).near);
for(const settings of [{projection:'orthographic'},{projectionMatrix:camera().P()},{maxAutoNear:0},{maxAutoNear:NaN},{maxAutoNear:-1}]){
 assert.deepEqual(camera({...cap,...settings}).P(),camera(settings).P());
}
console.log('camera near limit passed');

const fresh = sphere.patches({eye,pixels});
const saved = fresh.draw[0].origin.slice();
fresh.draw[0].origin.fill(-1);
assert.deepEqual(sphere.patches({eye,pixels}).draw[0].origin,saved);

// Scene bounds must not crop a close subject or shift an authored frustum.
for (const flat of [false,true]) {
 const n=flat?-3:.025, f=700, projectionMatrix=flat?
  [2,0,0,0,0,3,0,0,0,0,-2/(f-n),0,.2,-.1,-(f+n)/(f-n),1]:
  [2,0,0,0,0,3,0,0,.2,-.1,-(f+n)/(f-n),-1,0,0,-2*f*n/(f-n),0];
 for (const traced of [false,true]) for (const limits of [{},{near:3,far:10}]) {
  const v=camera({projectionMatrix,...limits},traced);
  assert.ok(Math.abs(v.near-n)<1e-8,`near ${v.near} instead of ${n}`);
  assert.ok(Math.abs(v.far-f)<1e-7);
  assert.equal(v.clip,v.near);
  v.P().forEach((x,i)=>assert.ok(Math.abs(x-projectionMatrix[i])<1e-9));
 }
}
