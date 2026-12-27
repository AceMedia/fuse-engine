import {fbx} from './fbx.js?v=3';
import {usda,dae,threeMF} from './exchange.js';

const utf=s=>new TextEncoder().encode(s);
const crcTable=Uint32Array.from({length:256},(_,v)=>{
 for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);
 return v;
});
// ZIP32. USDZ requires stored entries with each payload starting at a 64-byte boundary.
async function zip(files,aligned=false){
 const blocks=[],directory=[];
 let offset=0,size=0;
 for(const [path,value] of Object.entries(files)){
  const name=utf(path),raw=typeof value==='string'?utf(value):value;
  let crc=-1,bytes=raw,method=0;
  for(let i=0;i<raw.length;i++)crc=crcTable[(crc^raw[i])&255]^(crc>>>8);
  if(!aligned&&raw.length>512&&self.CompressionStream){
   try{
    const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    bytes=new Uint8Array(await new Response(stream).arrayBuffer());method=8;
   }catch{} // Older browsers can still write a stored archive.
  }
  const head=30+name.length,pad=aligned?4+((64-(offset+head+4)%64)%64):0;
  const local=new Uint8Array(head+pad),v=new DataView(local.buffer);
  v.setUint32(0,0x04034b50,true);local[4]=20;local[7]=8;local[8]=method;local[12]=33;
  v.setUint32(14,~crc,true);v.setUint32(18,bytes.length,true);v.setUint32(22,raw.length,true);
  v.setUint16(26,name.length,true);local[28]=pad;local.set(name,30);
  if(pad){v.setUint16(head,0x1986,true);local[head+2]=pad-4}
  const central=new Uint8Array(46+name.length),c=new DataView(central.buffer);
  c.setUint32(0,0x02014b50,true);central[4]=20;central.set(local.subarray(4,28),6);
  c.setUint32(42,offset,true);central.set(name,46);
  blocks.push(local,bytes);offset+=local.length+bytes.length;directory.push(central);size+=central.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);
 e.setUint32(0,0x06054b50,true);e.setUint16(8,directory.length,true);e.setUint16(10,directory.length,true);
 e.setUint32(12,size,true);e.setUint32(16,offset,true);
 return new Uint8Array(await new Blob([...blocks,...directory,end]).arrayBuffer());
}
function gltf(glb){
 const n=new DataView(glb.buffer).getUint32(12,true);
 const doc=JSON.parse(new TextDecoder().decode(glb.subarray(20,20+n)));
 const bin=glb.subarray(28+n);
 let encoded='';
 for(let i=0;i<bin.length;i+=24576)encoded+=btoa(String.fromCharCode(...bin.subarray(i,i+24576)));
 doc.buffers[0].uri='data:application/octet-stream;base64,'+encoded;
 return JSON.stringify(doc);
}
const srgb=Uint8Array.from({length:256},(_,i)=>Math.round(255*(i<=.8?12.92*i/255:1.055*(i/255)**(1/2.4)-.055)));
const fmt=x=>String(+x.toFixed(7));
// Independent UV islands per face avoid shared seams between interchangeable
// parts. Extend the edge colours into each tile's gutter for bilinear sampling.
async function bake({idx,paint,p}){
 const side=Math.ceil(Math.sqrt(idx.length/3)),tile=Math.min(16,Math.floor(4096/side));
 const width=side*tile,pad=Math.floor(tile/4),span=tile-1-2*pad;
 const canvas=new OffscreenCanvas(width,width),ctx=canvas.getContext('2d');
 const image=ctx.createImageData(width,width),pixels=image.data,uv=new Float64Array(idx.length*2);
 const gamma=Float64Array.from({length:256},(_,i)=>i<=.809?12.92*i:255*(1.055*(i/255)**(1/2.4)-.055));
 for(let i=0;i<idx.length;i+=3){
  const x0=(i/3%side)*tile,y0=Math.floor(i/3/side)*tile;
  const a=4*idx[i],b=4*idx[i+1],c=4*idx[i+2];
  for(let j=0;j<3;j++){
   uv[2*(i+j)]=(x0+pad+.5+(j===1?span:0))/width;
   uv[2*(i+j)+1]=1-(y0+pad+.5+(j===2?span:0))/width;
  }
  for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
   let s=Math.max(0,(x-pad)/span),t=Math.max(0,(y-pad)/span);
   const sum=Math.max(1,s+t);s/=sum;t/=sum;
   const k=4*((y0+y)*width+x0+x);
   for(let h=0;h<3;h++)pixels[k+h]=gamma[paint[a+h]]*(1-s-t)+gamma[paint[b+h]]*s+gamma[paint[c+h]]*t;
   pixels[k+3]=255;
  }
 }
 ctx.putImageData(image,0,0);
 const png=new Uint8Array(await (await canvas.convertToBlob({type:'image/png'})).arrayBuffer());
 canvas.width=canvas.height=1;
 return {uv,png,file:p.id+'_basecolor.png'};
}
function obj({pos,norm,idx,sections,p,atlas},files){
 const lines=['# Fuse Quest by AceMedia','mtllib '+p.id+'.mtl'],materials=[];
 let vertex=0,index=0;
 for(const {slot,item,vertices,indices} of sections){
  const name=(slot+'_'+item).replace(/[^a-z0-9_-]/gi,'_');
  materials.push('newmtl '+name,'Kd 1 1 1','Ka 0 0 0','Ks 0 0 0','illum 1','map_Kd '+atlas.file,'');
  lines.push('o '+name,'g '+name,'usemtl '+name);
  for(let j=vertex*3;j<(vertex+vertices)*3;j+=3){
   lines.push('v '+fmt(pos[j])+' '+fmt(pos[j+1])+' '+fmt(pos[j+2]),
    'vn '+fmt(norm[j])+' '+fmt(norm[j+1])+' '+fmt(norm[j+2]));
  }
  for(let j=index;j<index+indices;j++)lines.push('vt '+fmt(atlas.uv[j*2])+' '+fmt(atlas.uv[j*2+1]));
  for(let j=index;j<index+indices;j+=3){
   let f='f';
   for(let k=j;k<j+3;k++){
    const v=idx[k]+1;
    if(v<=vertex||v>vertex+vertices)throw Error('Invalid part boundary');
    f+=' '+v+'/'+(k+1)+'/'+v;
   }
   lines.push(f);
  }
  vertex+=vertices;index+=indices;
 }
 if(index!==idx.length||vertex*3!==pos.length)throw Error('Incomplete mesh');
 files[p.id+'.mtl']=materials.join('\n')+'\n';
 files[atlas.file]=atlas.png;
 files['OBJ-README.txt']='Extract this ZIP before opening the OBJ. Keep the MTL and PNG beside it. Import with split by object enabled and merge by material disabled. Each named part uses the same base colour atlas. If needed, assign the PNG to Albedo / Base Color as sRGB.\n';
 return lines.join('\n')+'\n';
}
function ply({pos,norm,paint,idx}){
 const lines=['# Fuse Quest by AceMedia'];
 lines[0]='ply\nformat ascii 1.0\ncomment Fuse Quest by AceMedia\nelement vertex '+pos.length/3+'\nproperty float x\nproperty float y\nproperty float z\nproperty float nx\nproperty float ny\nproperty float nz\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face '+idx.length/3+'\nproperty list uchar uint vertex_indices\nend_header';
 for(let i=0,k=0;i<pos.length;i+=3,k+=4){
  const p=[pos[i],pos[i+1],pos[i+2]].map(fmt).join(' '),n=[norm[i],norm[i+1],norm[i+2]].map(fmt).join(' ');
  const rgb=[0,1,2].map(j=>srgb[paint[k+j]]);
  lines.push(p+' '+n+' '+rgb.join(' '));
 }
 for(let i=0;i<idx.length;i+=3){
  const f=[idx[i],idx[i+1],idx[i+2]];
  lines.push('3 '+f.join(' '));
 }
 return lines.join('\n')+'\n';
}
function stl({pos,idx}){
 const data=new Uint8Array(84+50*idx.length/3),v=new DataView(data.buffer);
 data.set(utf('Fuse Quest by AceMedia, millimetres'));v.setUint32(80,idx.length/3,true);
 let off=84;
 for(let i=0;i<idx.length;i+=3){
  const [a,b,c]=[0,1,2].map(j=>{const k=3*idx[i+j];return [pos[k]*1000,-pos[k+2]*1000,pos[k+1]*1000]});
  const u=b.map((x,j)=>x-a[j]),w=c.map((x,j)=>x-a[j]);
  const n=u.map((_,j)=>u[(j+1)%3]*w[(j+2)%3]-u[(j+2)%3]*w[(j+1)%3]),l=Math.hypot(...n)||1;
  for(const x of [...n.map(x=>x/l),...a,...b,...c]){v.setFloat32(off,x,true);off+=4}
  off+=2;
 }
 return data;
}
self.onmessage=async({data:{mesh,glb,formats,credit}})=>{
 try{
  const {p,pos,targets}=mesh,files={};
  mesh.name=p.name;
  for(let j=0;j<targets.length;j++)if(p.values[j]){
   for(let i=0;i<pos.length;i++)pos[i]+=targets[j][i]*p.values[j];
  }
  mesh.targets=null;
  if(formats.includes('fbx')||formats.includes('obj')){
   self.postMessage({progress:'textures'});
   mesh.atlas=await bake(mesh);
  }
  const write={
   glb:()=>glb,gltf:()=>gltf(glb),fbx:()=>fbx(mesh),ply:()=>ply(mesh),obj:()=>obj(mesh,files),
   stl:()=>stl(mesh),dae:()=>dae(mesh),usda:()=>usda(mesh),usdz:()=>zip({[p.id+'.usda']:usda(mesh)},true),
   '3mf':()=>zip(threeMF(mesh))
  };
  for(const ext of formats){
   self.postMessage({progress:ext});
   const data=await write[ext]();
   files[p.id+'.'+ext]=typeof data==='string'?utf(data):data;
  }
  const multi=formats.length>1||formats.includes('obj');
  if(multi){files[p.id+'.json']=JSON.stringify(p,null,2);files['ART.txt']=credit}
  const bytes=multi?await zip(files):Object.values(files)[0];
  self.postMessage({blob:new Blob([bytes],{type:multi?'application/zip':'application/octet-stream'}),ext:multi?'zip':formats[0]});
 }catch(error){self.postMessage({error:String(error)})}
};
