import assert from 'node:assert/strict';
import {address,readTile,writeTile} from '../terrain/edits.mjs';
const edges=new Map();
for(let f=0;f<6;f++)for(let i=0;i<=512;i++)for(const [x,y] of [[0,i],[512,i],[i,0],[i,512]]){
 if((i===0||i===512))continue;
 const a=address(f,x,y).join(':');
 edges.set(a,(edges.get(a)||0)+1);
}
for(let f=0;f<6;f++)for(const i of [0,512])for(const j of [0,512]){ const a=address(f,i,j).join(":");edges.set(a,(edges.get(a)||0)+1); }
const inside=[...edges.values()].filter(n=>n===2).length;
assert.equal(edges.size,12*511+8);
assert.equal(inside,12*511);
assert.equal([...edges.values()].filter(n=>n===3).length,8);
for(const channel of ['h','c']){
 const tile=new Map([[0,channel==='h'?-32768:[255,0,90,1]],[1,channel==='h'?32767:[9,4,5,255]]]);
 const value=writeTile(tile,channel);
 assert.deepEqual(readTile('0.1.1',value,channel),tile);
 for(const bad of ['','!',value+value,value+' ',value.repeat(1000)])assert.throws(()=>readTile('0.1.1',bad,channel));
 for(const key of ['00.1.1','0.64.1','0.1.-1','0.0.0\n','5.0.0'])assert.throws(()=>readTile(key,value,channel,false));
}
assert.throws(()=>readTile('0.1.1',writeTile(new Map([[8,2]]),'h'),'h'));
console.log('All cube edges and corners share addresses. Tile round trips and invalid records passed.');
import {editField} from '../terrain/edits.mjs';
const dot=(channel,index,v)=>writeTile(new Map([[index,v]]),channel);
const edits={h:{'0.32.32':dot('h',0,1024)},c:{'0.32.32':dot('c',0,[255,0,0,255])}};
const plane=editField(edits,{half:[8,4]});
assert.equal(plane.rise(0,0,0),1/64);
assert.equal(plane.rise(0,10,1/512),1/128);
assert.equal(plane.rise(1/512,0,0),0);
const col=[0,0,1];plane.paint(0,0,1/512,col);assert.deepEqual(col,[.5,0,.5]);
for(let f=0;f<6;f++)for(const side of [0,512]){
 const [key,index]=address(f,side,256);
 const ball=editField({h:{[key]:dot('h',index,-1024)}},{round:true});
 const p=[0,0,0];p[f>>1]=f&1?1:-1;p[((f>>1)+(f&1?1:2))%3]=side?1:-1;
 for(const delta of [1,1-1e-9,1+1e-9]){
  const q=p.slice();q[f>>1]*=delta;
  assert.ok(Math.abs(ball.rise(...q)+1/64)<1e-7);
 }
}
console.log('Rectangular planes, paint, height and sampling across cube edges passed.');
import {dab,applyDabs} from '../terrain/edits.mjs';
const globe={round:true,radius:100,centre:[10,20,30]};
const stroke={point:[110,120,130],radius:4,height:1};
const one=dab({},globe,stroke);
assert.equal(new Set(Object.keys(one.h).map(k=>k[0])).size,3);
const two=dab(one,globe,{...stroke,colour:[.2,1,.3]});
assert.equal(one.h,two.h);assert.equal(one.c,undefined);
const result=editField(two,globe);
assert.ok(Math.abs(result.rise(1,1,1)*100-1)<.001);
for(const point of [[1,.999,1],[.999,1,1],[1,1,.999]])assert.ok(result.rise(...point)>.009);
const paint=[0,0,0];result.paint(1,1,1,paint);
assert.equal(paint[1],1);
const island={half:[8,4],up:[2,-1]};
const flatStroke={point:[0,0,4],radius:.01,height:-1};
const dent=dab({},island,flatStroke);
assert.equal(editField(dent,island).rise(0,0,0),-.125);
assert.deepEqual(dab(dent,island,{...flatStroke,erase:true}),{});
assert.equal(dab(one,globe,{...stroke,opacity:0}),one);
console.log('A brush crosses three faces, keeps paint separate and erases a dent on reversed ground.');
import {create} from '../terrain/edits.mjs';
import {create as original} from '../dist/fuse-terrain.mjs';
for(const shape of [globe,island]){
 const recipe={seed:4,sea:0,relief:0};
 const base=create(recipe,shape);
 assert.deepEqual(base.build({detail:16}),original(recipe,shape).build({detail:16}));
 const mark=shape.round?{point:[110,20,30],radius:10,height:1}:flatStroke;
 const data=dab(dab({},shape,mark),shape,{...mark,colour:[1,0,1]});
 const land=create({...recipe,edits:data},shape);
 const h=land.height(...mark.point);
 assert.ok(Math.abs(h-mark.height)<.001);
 for(const mesh of [land.build({detail:16}),land.patch({face:shape.round?1:0,x:0,y:0,level:0},{skirt:false})]){
  const i=mesh.heights.findIndex(v=>Math.abs(v-h)<1e-5);
  assert.ok(i>=0);
  assert.deepEqual(Array.from(mesh.colours.slice(i*3,i*3+3)),[1,0,1]);
 }
}
console.log('Collision, full mesh and streamed patches agree on dents and paint, untouched terrain is identical.');

let answer;
globalThis.self={postMessage(mesh,transfer){answer=structuredClone(mesh,{transfer});}};
await import('../terrain/patch-worker.mjs');
const tile={face:1,level:0,x:0,y:0};
const recipe={seed:34,relief:.03,sea:0};
const bump={point:[110,20,30],radius:12,height:3};
const edited=create({...recipe,edits:dab({},globe,bump)},globe);
const wanted=edited.patch(tile,{water:true});
assert.notDeepEqual(wanted.heights,original(recipe,globe).patch(tile,{water:true}).heights);
self.onmessage({data:structuredClone({id:7,shape:globe,recipe:edited.settings})});
self.onmessage({data:{id:7,tile}});
assert.deepEqual(answer.heights,wanted.heights);
assert.deepEqual(answer.positions,wanted.positions);
self.onmessage({data:{id:7,remove:true}});
console.log('The terrain worker reconstructs edited heights from the serialised recipe.');

const trail=[stroke,{...stroke,height:-.5},{...stroke,colour:[1,0,0]},{...stroke,colour:[0,0,1],opacity:.5}];
assert.deepEqual(applyDabs({},globe,trail),trail.reduce((e,s)=>dab(e,globe,s),{}));
assert.ok(edited.heightBound>=3 && edited.heightBound<original(recipe,globe).heightBound+3.01);
