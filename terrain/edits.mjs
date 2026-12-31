// Each face has 64 by 64 tiles of eight cells. A sample on a tile line belongs
// to the following tile, except the outer edge. Cube edges have a single owner.
const N=512, tileSize=8, last=63;
const axisOf=p=>{
 const x=Math.abs(p[0]),y=Math.abs(p[1]),z=Math.abs(p[2]);
 return x>=y&&x>=z?0:y>=z?1:2;
};
function faceOf(p) {
 const a=axisOf(p);
 return 2*a+Number(p[a]>0);
}
function axes(face) {
 const a=face>>1;
 return [a,(a+(face&1?1:2))%3,(a+(face&1?2:1))%3];
}
function direction(face,i,j) {
 const [a,b,c]=axes(face),p=[0,0,0];
 const bend=t=>t===0?-1:t===N?1:Math.tan((2*t/N-1)*Math.PI/4);
 p[a]=face&1?1:-1;p[b]=bend(i);p[c]=bend(j);
 return p;
}
function square(p,face) {
 const [a,b,c]=axes(face),scale=Math.abs(p[a]);
 const grid=t=>N*(.5+2*Math.atan(t/scale)/Math.PI);
 return [grid(p[b]),grid(p[c])];
}
export function address(face,i,j,round=true) {
 if(round&&(i===0||j===0||i===N||j===N)){
  const p=direction(face,i,j),owner=faceOf(p);
  if(owner!==face){
   face=owner;[i,j]=square(p,face).map(Math.round);
  }
 }
 const x=Math.min(last,i>>3),y=Math.min(last,j>>3);
 return [face+'.'+x+'.'+y,(j-tileSize*y)*9+i-tileSize*x];
}

// Sparse records sorted by index. A signed height is in 1/65536 of the reach.
// Paint records contain four bytes of linear RGBA. Zero samples are absent.
export function readTile(key,data,channel,round=true) {
 const step=channel==='h'?3:5;
 if(!/^[0-5]\.(?:[0-9]|[1-5][0-9]|6[0-3])\.(?:[0-9]|[1-5][0-9]|6[0-3])$/.test(key)||
    !['h','c'].includes(channel)||typeof data!=='string'||!data.length||data.length>540)throw RangeError('Invalid terrain tile');
 const [face,x,y]=key.split('.').map(Number);
 const raw=atob(data);
 if((!round&&face)||raw.length%step||btoa(raw)!==data)throw RangeError('Invalid terrain records');
 let prev=-1;
 const out=new Map();
 for(let k=0;k<raw.length;k+=step){
  const n=raw.charCodeAt(k),i=x*8+n%9,j=y*8+Math.floor(n/9);
  if(n<=prev||n>80||address(face,i,j,round)[0]!==key)throw RangeError('Invalid terrain address');
  const v=step===3?(raw.charCodeAt(k+1)<<24>>16)|raw.charCodeAt(k+2):Array.from(raw.slice(k+1,k+5),c=>c.charCodeAt(0));
  if(step===3?!v:!v[3])throw RangeError('Empty terrain sample');
  out.set(n,v);prev=n;
 }
 return out;
}
export function writeTile(samples,channel){
 let raw='';
 for(const [n,v] of [...samples].sort(([a],[b])=>a-b)){
  if(channel==='h'){
   if(!Number.isInteger(v)||v< -32768||v>32767)throw RangeError('Invalid height');
   if(v)raw+=String.fromCharCode(n,v>>8&255,v&255);
  }else{
   if(!Array.isArray(v)||v.length!==4||v.some(x=>!Number.isInteger(x)||x<0||x>255))throw RangeError('Invalid paint');
   if(v[3])raw+=String.fromCharCode(n,...v);
  }
 }
 return btoa(raw);
}

export function editField(edits,{round=false,half=[1,1],up=[1,1]}={}){
 const layers={h:new Map(),c:new Map()};
 let bytes=0,bound=0;
 if(!edits||typeof edits!=='object'||Array.isArray(edits))throw RangeError('Invalid terrain edits');
 for(const channel of Object.keys(edits)){
  const table=edits[channel];
  if(!Object.hasOwn(layers,channel)||!table||typeof table!=='object'||Array.isArray(table))throw RangeError('Invalid terrain channel');
  for(const key of Object.keys(table)){
   const data=table[key];
   if(typeof data!=='string'||(bytes+=data.length+key.length)>2097152)throw RangeError('Too many terrain edits');
   const samples=readTile(key,data,channel,round);
   if(channel==='h')for(const h of samples.values())bound=Math.max(bound,Math.abs(h)/65536);
   layers[channel].set(key,samples);
  }
 }
 const a=(up[0]+1)%3,b=(up[0]+2)%3,reach=Math.max(...half);
 function sample(layer,x,y,z,out,at){
  if(!layer.size)return 0;
  const p=[x,y,z],f=round?faceOf(p):0;
  const [s,t]=round?square(p,f):[(1+p[a]*reach/half[0])*N/2,(1+p[b]*reach/half[1])*N/2];
  if(!(s>=0&&s<=N&&t>=0&&t<=N))return 0;
  const i=Math.min(N-1,Math.floor(s)),j=Math.min(N-1,Math.floor(t)),u=s-i,v=t-j;
  let total=0,r=0,g=0,blue=0;
  for(let k=0;k<4;k++){
   const weight=(k&1?u:1-u)*(k&2?v:1-v);
   if(!weight)continue;
   const [key,n]=address(f,i+(k&1),j+(k>>1),round);
   const val=layer.get(key)?.get(n);
   if(val===undefined)continue;
   if(!out){total+=weight*val;continue;}
   const alpha=weight*val[3]/255;
   total+=alpha;r+=alpha*val[0];g+=alpha*val[1];blue+=alpha*val[2];
  }
  if(out&&total){
   out[at]=out[at]*(1-total)+r/255;
   out[at+1]=out[at+1]*(1-total)+g/255;
   out[at+2]=out[at+2]*(1-total)+blue/255;
  }
  return total;
 }
 return {
  bound,
  rise:(x,y,z)=>sample(layers.h,x,y,z)/65536,
  paint:(x,y,z,out,at=0)=>sample(layers.c,x,y,z,out,at)
 };
}

// Brush centre in local metres. A dab changes only the channel and tiles it
// touches, leaving the original recipe available for undo.
export function dab(edits,shape,stroke){
 return applyDabs(edits,shape,[stroke]);
}
function touch(edits,shape,changes,{point,radius,height,colour,opacity=1,erase=false}){
 const {round=false,half=[1,1],up=[1,1],centre=[0,0,0]}=shape;
 const reach=round?shape.radius:Math.max(...half);
 const channel=colour!==undefined?'c':'h';
 if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)||
  !Number.isFinite(reach)||reach<=0||!Number.isFinite(radius)||radius<=0||radius>reach/2||
  !Number.isFinite(opacity)||opacity<0||opacity>1||
  (channel==='h'?!Number.isFinite(height):!Array.isArray(colour)||colour.length!==3||colour.some(v=>!Number.isFinite(v)||v<0||v>1)))
  throw RangeError('Invalid world brush');
 const p=point.map((v,k)=>(v-centre[k])/reach),r=radius/reach;
 const a=(up[0]+1)%3,b=(up[0]+2)%3;
 if(round){
  const len=Math.hypot(...p);
  if(!len||!Number.isFinite(len))throw RangeError('Choose a point on the surface');
  for(let k=0;k<3;k++)p[k]/=len;
 }else p[up[0]]=0;
 const touched=changes[channel];
 const bounds=(v,scale)=>[Math.max(0,Math.floor((1+(v-r)*scale)*N/2)),Math.min(N,Math.ceil((1+(v+r)*scale)*N/2))];
 for(let f=0;f<(round?6:1);f++){
  let left,right,top,bottom;
  if(round){
   const [axis,u,v]=axes(f),d=p[axis]*(f&1?1:-1);
   if(d+r<1/Math.sqrt(3)-1e-12)continue;
   // Bound the cap by its box in direction space before projection.
   const region=x=>{
    const lo=Math.max(1/Math.sqrt(3),d-r),hi=d+r;
    const grid=t=>N*(.5+2*Math.atan(t)/Math.PI);
    return [Math.max(0,Math.floor(grid((x-r)/(x<r?lo:hi)))),Math.min(N,Math.ceil(grid((x+r)/(x>-r?lo:hi))))];
   };
   [left,right]=region(p[u]);[top,bottom]=region(p[v]);
  }else{
   [left,right]=bounds(p[a],reach/half[0]);[top,bottom]=bounds(p[b],reach/half[1]);
  }
  for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
   let distance;
   if(round){
    const q=direction(f,i,j);
    if(faceOf(q)!==f)continue;
    const m=1/Math.hypot(...q);
    distance=Math.hypot(q[0]*m-p[0],q[1]*m-p[1],q[2]*m-p[2]);
   }else distance=Math.hypot((2*i/N-1)*half[0]/reach-p[a],(2*j/N-1)*half[1]/reach-p[b]);
   if(distance>=r)continue;
   const t=1-distance/r,w=opacity*t*t*(3-2*t);
   const [key,n]=address(f,i,j,round);
   let tile=touched.get(key);
   if(!tile){
    const old=edits[channel]?.[key];
    tile=old?readTile(key,old,channel,round):new Map();
    touched.set(key,tile);
   }
   if(channel==='h'){
    const before=tile.get(n)||0;
    const after=erase?before*(1-w):before+w*height*65536/reach;
    tile.set(n,Math.max(-32768,Math.min(32767,Math.round(after))));
   }else{
    const before=tile.get(n)||[0,0,0,0],keep=before[3]/255*(1-w),add=erase?0:w,alpha=keep+add;
    const rgb=colour.map((c,k)=>alpha?Math.round((before[k]*keep+c*255*add)/alpha):0);
    tile.set(n,[...rgb,Math.round(255*alpha)]);
   }
  }
 }
}

// A stroke can pass through one tile many times. Decode and encode it once.
export function applyDabs(edits={},shape,strokes){
 const changes={h:new Map(),c:new Map()};
 for(const stroke of strokes)touch(edits,shape,changes,stroke);
 let result=edits;
 for(const channel of ['h','c']){
  const next=commitTiles(edits,channel,changes[channel]);
  if(!next)continue;
  result={...result,[channel]:next};
  if(!Object.keys(next).length)delete result[channel];
 }
 return result;
}
function commitTiles(edits,channel,touched){
 let next;
 for(const [key,tile] of touched){
  const data=writeTile(tile,channel);
  if(data===(edits[channel]?.[key]||''))continue;
  next??={...edits[channel]};
  if(data)next[key]=data;else delete next[key];
 }
 return next;
}

// Workers receive the compact recipe. Decode once per world on each thread.
import { create as terrain } from '../dist/fuse-terrain.mjs';
export function create(recipe={},shape={}){
 if(!recipe.edits)return terrain(recipe,shape);
 const world=terrain(recipe,shape,editField(recipe.edits,shape));
 world.settings.edits=recipe.edits;
 return world;
}
