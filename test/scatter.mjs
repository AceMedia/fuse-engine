import { scatterCopies } from '../terrain/stream.mjs';
import assert from 'node:assert/strict';
import { create } from '../dist/fuse-terrain.mjs';
for (const shape of [{round:true,radius:50},{half:[45,30],up:[2,-1]},{half:[50,50],up:[0,1]}]) {
 const world=create({preset:'earth',seed:4,sea:.25},{...shape,centre:[10,20,-30]});
 const n=2**world.scatterLevel, all=new Set(), counts={tree:0,rock:0,grass:0};
 for(let f=0;f<(shape.round?6:1);f++)for(let x=0;x<n;x++)for(let y=0;y<n;y++){
  const group=scatterCopies(world.scatter(f,x,y));
  assert.deepEqual(scatterCopies(world.scatter(f,x,y)),group);
  for(const [kind,mat] of Object.entries(group)) {
   assert.equal(mat.length%16,0);
   for(let i=0;i<mat.length;i+=16){
    const p=mat.slice(i+12,i+15),h=world.height(...p);
    assert.ok(h>0);
    const up=Array.from(p,(v,k)=>v-world.centre[k]),r=Math.hypot(...up);
    const expected=shape.round?up.map(v=>v/r):[0,1,2].map(k=>k===shape.up[0]?shape.up[1]:0);
    assert.ok(Math.abs(h-(shape.round?r-world.radius:up[shape.up[0]]*shape.up[1]))<.001);
    const size=Math.hypot(...mat.slice(i+4,i+7));
    assert.ok(expected.every((v,k)=>Math.abs(mat[i+4+k]/size-v)<1e-5));
    assert.ok(!all.has(String(p)));all.add(String(p));counts[kind]++;
   }
  }
 }
 assert.ok(Object.values(counts).every(Boolean));
 assert.throws(()=>scatterCopies(world.scatter(0,n,0)));assert.throws(()=>scatterCopies(world.scatter(0,0,0,NaN)));
 assert.ok(Object.values(scatterCopies(world.scatter(0,0,0,0))).every(m=>!m.length));
 console.log('seeded scatter',shape,counts);
}
for(const preset of ['desert','ice','moon','lava']){
 const world=create({preset,sea:0},{half:[15,15]});
 const {tree,grass}=scatterCopies(world.scatter(0,0,0));assert.equal(tree.length+grass.length,0);
}
import { scatterStream } from '../terrain/stream.mjs';
const big=create({seed:12,sea:0},{round:true,radius:5000});
let made=0;
const update=scatterStream({...big,scatter(...args){ made++;return big.scatter(...args); }});
const a=[5000,0,0],b=[5000,32,0];
const first=update([a]);
assert.equal(made,9);
assert.equal(update([a,a]),null);
assert.equal(made,9);
assert.ok(update([b]));
assert.equal(made,12);
assert.deepEqual(update([a]),first);
const edge=update([[5000,5000,0]]);
assert.equal(update([[4999,5000,0],[5000,5000,0]])!==null,true);
assert.ok(edge.rock.length);
assert.ok(Object.values(update([])).every(m=>!m.length));
assert.deepEqual(update([a]),first);
console.log('scatter cache, seam and return passed');
const flat=scatterStream(create({sea:0},{half:[5000,5000]}));
assert.equal(flat([[1e30,0,1e30]]),null);
assert.throws(()=>update([[Infinity,0,0]]));
const reduced=big.scatter(0,1,1,.5),full=big.scatter(0,1,1);
assert.ok(reduced.length<full.length&&reduced.length>0);
for(const p of reduced)assert.ok(full.some(other=>JSON.stringify(other)===JSON.stringify(p)));
console.log('scatter density and distant positions passed');
