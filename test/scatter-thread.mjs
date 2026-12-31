import { Worker } from 'node:worker_threads';
import assert from 'node:assert/strict';
import {create as editedWorld,dab} from '../terrain/edits.mjs';
import { create } from '../dist/fuse-terrain.mjs';
import { scatterPool,scatterStream } from '../terrain/stream.mjs';
const real=globalThis.Worker;
let starts=0,stops=0;
globalThis.Worker=class {
 constructor(url){
  starts++;
  const source=`
   import {parentPort} from 'node:worker_threads';
   globalThis.self={postMessage:(data,buffers)=>parentPort.postMessage(data,buffers)};
   await import('${url.href}');
   parentPort.on('message',data=>self.onmessage({data}));`;
  this.w=new Worker(new URL('data:text/javascript,'+encodeURIComponent(source)));
  this.w.on('message',data=>this.onmessage({data}));
  this.w.on('error',e=>this.onerror(e));
 }
 postMessage(d){this.w.postMessage(d)}
 terminate(){stops++;this.w.terminate()}
};
const pool=scatterPool();
try {
 const world=create({seed:32,sea:0},{round:true,radius:5000}), a=[[5000,0,0]],b=[[5000,0,32]],c=[[5000,100,300]];
 const first=Promise.withResolvers(),second=Promise.withResolvers(),third=Promise.withResolvers(),started=[];
 const one=pool.register(world,1,g=>{started.push(1);first.resolve(g)},first.reject);
 const two=pool.register(world,.5,g=>{started.push(2);second.resolve(g)},second.reject);
 const gone=pool.register(world,.5,()=>assert.fail(),()=>assert.fail());
 gone.view(c);gone.close();
 one.view(a);two.view(b);one.view(c);
 assert.deepEqual(await first.promise,scatterStream(world)(c));
 assert.deepEqual(await second.promise,scatterStream(world,.5)(b));
 assert.equal(starts,1);
 const again=pool.register(world,1,third.resolve,third.reject);
 one.close();two.close();again.view(a);again.view(b);again.view(a);
 assert.deepEqual(await third.promise,scatterStream(world)(a));
 assert.equal(started.length,2);
 const shape={round:true,radius:5000},stroke={point:a[0],height:6,radius:160};
 const edited=editedWorld({...world.settings,edits:dab({},shape,stroke)},shape);
 const expected=scatterStream(edited)(a);
 assert.notDeepEqual(expected,scatterStream(world)(a));
 const ready=Promise.withResolvers();
 const altered=pool.register(edited,1,ready.resolve,ready.reject);
 altered.view(a);
 assert.deepEqual(await ready.promise,expected);
 altered.close();
 again.close();assert.equal(stops,1);
 assert.throws(()=>again.view(c));assert.throws(()=>pool.register(world,1,()=>{},()=>{}));
 console.log('shared scatter worker, coalesced camera changes, stale replies and cleanup passed');
} finally {if(!stops)pool.close();globalThis.Worker=real;}
