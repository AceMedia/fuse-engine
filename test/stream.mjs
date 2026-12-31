import assert from 'node:assert/strict';
import Engine from '../dist/fuse-engine.mjs';
import { create } from '../dist/fuse-terrain.mjs';
import { collisionTiles, collisionStream } from '../terrain/stream.mjs';
const P = Engine.physics;
const sphere = create({ seed:4 }, {round:true, radius:5000});
for (const s of [-1,1]) for (const t of [-1,1]) for (let a=0;a<3;a++) {
  const p = [0,0,0]; p[a] = s; p[(a+1)%3] = t;
  const edge = collisionTiles(sphere,[p]);
  assert.equal(edge.length,9);
  assert.equal(new Set(edge.map(t=>t.face)).size,2);
  for (const k of [-1,1]) {
    const corner = p.slice(); corner[(a+2)%3] = k;
    const around = collisionTiles(sphere,[corner]);
    assert.equal(around.length,8);
    assert.equal(new Set(around.map(t=>t.face)).size,3);
    for (const tile of around) {
      const {origin} = sphere.patch(tile,{skirt:false});
      assert.ok(Math.hypot(...origin.map((v,i)=>v-corner[i]*5000/Math.sqrt(3))) < 50);
    }
  }
}
console.log('all face joins and corners passed');
for (const round of [false,true]) {
  const centre = [1e7,2e7,-3e7], radius=5000;
  const land = create({ relief:0, sea:0 },{round, radius, half:[5000,5000],centre});
  const scene=P.createWorld(), update=collisionStream(land,P,scene,'land');
  const p=[centre[0],centre[1]+(round?radius:0)+1,centre[2]];
  assert.deepEqual(update([p,p]),{count:9,added:9});
  const first = scene.bodies.slice();
  land.patches({ eye:[0,0,0], pixels:500 });
  assert.deepEqual(update([p]),{count:9,added:0});
  assert.ok(first.every((b,i)=>scene.bodies[i]===b));
  P.addBody(scene,{id:'me', kind:'character',shape:P.shapes.capsule(.3,1.8),p,mass:70,layer:'player'});
  let swaps=0, air=0, worst=0;
  for (let i=0;i<480;i++) {
    const pos=P.placeOf(scene,'me').t, delta=pos.map((v,k)=>v-centre[k]);
    const state=update([pos]);
    swaps+=state.added;
    assert.equal(state.count,9);
    if (i>30) {
      if (!P.bodyOf(scene,'me').character.grounded) air++;
      worst=Math.max(worst,Math.abs((round?Math.hypot(...delta)-radius:delta[1])-.9));
      P.setCharacterInput(scene,'me',{move:[5,0]});
    }
    P.step(scene);
  }
  console.log({round,swaps,air,worst,travel:P.placeOf(scene,'me').t[0]-p[0]});
  assert.ok(swaps>=6 && air===0 && worst<.02);
  assert.equal(update([]).count,0);
  assert.equal(scene.bodies.length,1);
}
{
  const scene=P.createWorld(), update=collisionStream(sphere,P,scene,'hills');
  const north=[0,5000,0], south=[0,-5000,0];
  assert.equal(update([north,south]).count,18);
  assert.equal(update([north]).count,9);
  assert.equal(update([north,south]).added,9);
  assert.equal(update([south,north]).added,0);
  let worst=0, missed=0, rays=0;
  for (let a=0;a<3;a++) for(const s of [-1,1]) for(const t of [-1,1]) for(const z of [-1,0,1]) {
    const dir=[0,0,0]; dir[a]=s; dir[(a+1)%3]=t; dir[(a+2)%3]=z;
    const point=dir.map(v=>v*5000/Math.hypot(...dir));
    update([point]);
    for(const d of [-.001,0,.001]) {
      const q=point.slice(); q[a]+=d;
      const start=q.map(v=>v*6000/Math.hypot(...q));
      const hit=P.raycast(scene,start,q.map(v=>-v),2500);
      rays++;
      if(!hit) { if(missed<9) console.log("miss",dir,d,sphere.height(...q),scene.bodies.length); missed++; continue; }
      worst=Math.max(worst,Math.abs(hit.distance-(1000-sphere.height(...q))));
    }
  }
  console.log({rays,missed,worst});
  assert.equal(missed,0);
  assert.ok(worst<.01);
}
// A late worker reply cannot enter a different world's cache, even for identical tile keys.
{
 const { patchPool,patchStream } = await import('../terrain/stream.mjs');
 const original=globalThis.Worker, workers=[];
 globalThis.Worker=class {
  constructor(){workers.push(this);}
  postMessage(job){if(job.tile){assert.ok(!this.job);this.job=job;}}
  finish(){const {id,tile}=this.job;this.job=null;this.onmessage({data:{...tile,source:id}});}
  terminate(){this.stopped=true;}
 };
 try {
  const pool=patchPool(), news=[0,0],errors=[];
  const make=i=>patchStream(sphere,()=>news[i]++,e=>errors.push(e.message),pool);
  const first=make(0),second=make(1),view={eye:[0,5001,0],pixels:600,limit:6};
  assert.equal(workers.length,2);
  assert.equal(first.view(view).pending,6);assert.equal(second.view(view).pending,6);
  first.close();assert.ok(workers.every(w=>!w.stopped));
  for(let i=0;i<8;i++)for(const w of workers)if(w.job)w.finish();
  const result=second.view(view);
  assert.deepEqual(news,[0,6]);assert.equal(result.draw.length,6);assert.ok(result.draw.every(t=>t.source===2));
  assert.equal(result.pending,0);
  result.draw.length=0;
  assert.equal(second.view({...view,eye:[1,5001,1]}).draw.length,6);
  const closer={...view,limit:12};
  const loading = second.view(closer);
  assert.ok(loading.pending>0);
  assert.equal(loading.draw.length,6);
  for(let i=0;i<12;i++)for(const w of workers)if(w.job)w.finish();
  assert.equal(second.view(closer).draw.length,12);
  assert.equal(second.view(view).draw.length,6);
  // Every frame must cover each face exactly once, including while the
  // camera crosses a seam and the worker cache replaces distant tiles.
  let current=second.view(view).draw, steps=0;
  for(const eye of [[0,5001,0],[1,5001,4],[3500,3500,1],[-5001,0,0],[0,0,-5001],[0,50000,0]]){
   const request={eye,pixels:600,limit:126};
   second.view(request);
   for(let i=0;i<200;i++)for(const w of workers)if(w.job)w.finish();
   const target=second.view(request);
   assert.equal(target.pending,0);
   const goal=target.draw;
   for(let i=0;current!==goal;i++){
    assert.ok(i<100,'transition converges');
    const before=current.map(t=>t.key);
    const next=second.advance(current,goal,126);
    assert.deepEqual(current.map(t=>t.key),before);
    assert.ok(next.length<=126);
    const keys=new Set(next.map(t=>t.key)),areas=Array(6).fill(0);
    assert.equal(keys.size,next.length);
    const replaced=before.filter(k=>!keys.has(k)).length;
    assert.ok(replaced<=5,'replaced '+replaced+' tiles in one update');
    for(const t of next){
     let {face,level,x,y}=t;
     areas[face]+=4**(-level);
     while(level>0){
      level--;x>>=1;y>>=1;
      assert.ok(!keys.has([face,level,x,y].join('/')),'parent and child overlap');
     }
    }
    assert.deepEqual(areas,Array(6).fill(1));
    current=next;steps++;
   }
  }
  assert.ok(steps>40);
  console.log(steps,'complete intermediate surfaces');
  const third=make(0);third.view(view);workers[0].onerror({message:'failed worker'});
  assert.deepEqual(errors,['failed worker','failed worker']);assert.ok(workers.every(w=>w.stopped));
  assert.throws(()=>third.view(view),/closed/);
  assert.throws(()=>second.view(view),/closed/);
 } finally {if(original)globalThis.Worker=original;else delete globalThis.Worker;}
 console.log('shared worker cleanup, stale replies and error handling passed');
}
