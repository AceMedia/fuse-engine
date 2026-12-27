// Fuse wardrobe 1. A preset contains choices only. No scripts, asset paths or URLs.
const looks = [
 ['john_iceman','John “Iceman” Rounce','iceman waves cutoff denim biker','f9ab78 4c2725 8c4c36 3f5987 374974 ffd284 74abd7',[.37,.13,.08,.24,.1,.11],{moustache:'swept',ears:'silver',kit:'midland',back:'crossed',ink:'roses'}],
 ['dog_ozzy','Ozzy · Terrier',null,null,[0,0,0],{dog:'terrier',collar:'red'}],
 ['d3_ozzy_dogfolk','Ozzy · Dogfolk','ozzy none track cargo trainer','fff4de 372b32 824523 ac3036 382f40 ffe6ba 754427',[-.45,-.22,-.24,-.9],{tail:'terrier'}],
 ['busker_alternative','Verse','verse tousled hoodie cargo hiker','eba272 34222b 8d5442 373748 353040 ed7654 865440',[-.39,-.35,-.29,.25],{back:'guitar',beard:'scruff'}],
 ['rapper_playful','Loop','loop quiff varsity joggers trainer','d7804d 422531 854539 9462ce 5f3985 32bdcb 602828',[0,-.12,.01,-.36],{kit:'chain',eyes:'gold',moustache:'curl',ears:'silver'}],
 ['femme_boy','Femboy · Track club','heart swoop race race trainer','f5b37e 301d3c 914d82 c82342 b31d42 fff3c8 956538',[-.67,-.69,-.01,-.28,-.26,.33],{liner:'cat',paint:'blush',ears:'silver'}],
 ['tomboy','Tomboy · Varsity','strong fade varsity shorts hiker','975132 2c1a28 77382c 155061 302c43 259ca4 874528',[-.04,-.3,-.18,-.05,.21],{ears:'silver'}],
 ['transfemme_style','Transfemme · Pastel','heart braided varsity pleats trainer','c37b4c 311d39 683965 f38dbe 362944 7dd6fe 844324',[-.42,-.54,.63,-.17,.67,.47],{liner:'ice',paint:'stars',ears:'silver'}],
 ['transmasc_style','Transmasc · Lilac','soft silver canvas cargo trainer','f3af7b c2aeb7 f9e1cf 9481ce 393148 ececff 4198c8',[.11,-.22,-.24,.13,-.2],{ears:'silver'}],
 ['human_petite','Petite · Citrus','heart buns track cargo trainer','874328 301b32 b53965 ff542a 3b214b ffc220 704626',[-.75,-.5,-.41,-1,.23,.21],{paint:'freckles'}],
 ['human_muscular','Muscular · Azure','strong fade sport shorts trainer','914e30 231a24 713831 124888 d5eaf3 63fafa 975530',[1,-.51,-.03,.98,.44,.32]],
 ['human_plus_size','Plus size · Mulberry','round corkscrew wrapcoat wide trainer','c48554 472652 c89acf 942666 4d325d ffc633 624530',[.92,.99,.81,-.18,.76,.82],{eyes:'round',liner:'gilt'}],
 ['human_mature','Mature · Pine','mature silver overcoat blade trainer','e19662 cdc4cd fefbf8 1c685c 28273b c0e868 748da4',[.12,.3,.13,-.39],{eyes:'round'}],
 ['drag_glam','Drag · Royal','heart sculpt glam flare platform','a25535 193392 6789fc 6b3195 381756 ffc63d a2532b',[.08,-.8,.69,.5,.71,.66],{liner:'gilt',paint:'glitter',ears:'silver'}],
 ['drag_goth','Drag · Midnight','heart crest goth denim rivet','f6d1bd 1f1723 704268 3d2738 241c28 db2939 74859e',[-.33,-.61,.47,.56,.49,.36],{liner:'graphic',paint:'moons'}],
 ['drag_king','Drag · Cabaret','strong quiff king race hiker','d38e60 342338 763b4e 902335 2f2142 ffca57 6c422b',[.59,-.31,.19,.45,.12],{moustache:'handlebar',beard:'soul',liner:'liner'}],
 ['drag_androgynous','Drag · Prism','soft corkscrew prism flare prism','804026 1bc9d4 88faf5 895bb4 b38ada dcfd58 fcbe3f',[.04,-.5,.25,.29],{liner:'electric',paint:'festival'}],
 ['c1_sheffield_dj','Sheffield · DJ','heart wrap overcoat cargo trainer','bd7144 104846 299d7e 105d6c 252138 fbc74a 86592c',[-.24,-.24,.21,-.11,.4],{eyes:'gold',ears:'silver',kit:'dj'}],
 ['c1_ska_fan','Sheffield · Ska fan','strong ska polo denim hiker','fbbd93 e1d3ca fff9ed a6283a 283557 fcf2dc 568ca4',[.72,.86,.37,-.31],{eyes:'round',beard:'chin',moustache:'handlebar',ink:'roses',kit:'braces'}],
 ['c1_goth_printmaker','Sheffield · Printmaker','feline cascade goth tights biker','f2b288 173779 5176e3 272531 373041 4b68cc 5d88bd',[-.43,-.44,.43,.31,.48],{liner:'cat',ears:'silver',kit:'apron'}],
 ['c1_parkour_runner','Sheffield · Runner','strong locs work race trainer','804122 2a1923 683626 fc7622 292b4d fbe9ce 734226',[.36,-.28,-.07,.48],{beard:'boxed',kit:'runner'}],
 ['c1_skater','Sheffield · Skater','soft curls skate board trainer','f3bb9d a44629 f88549 9bc8b1 a26daf fff1ce 457b54',[.48,.45,.58,-.54,.29,.46],{paint:'freckles',ears:'silver',back:'board'}]
];
export const colours=['Skin','Hair','Highlights','Jacket','Trousers','Accent','Iris'];
const optional=['hair','beard','moustache','liner','paint','ears','eyes','ink','back','kit','tail'];
export const presets=looks.map(([id,name,look,palette,values,more])=>{
 const [face,hair,jacket,legs,shoes]=look?.split(' ')||[];
 return {version:1,id,name,parts:look?{face,jacket,legs,shoes,...Object.fromEntries(optional.map(k=>[k,'none'])),hair,...more}:more,
 palette:palette?.split(' ')||[],values:Array.from({length:look?7:3},(_,i)=>i===6?(id==="john_iceman"?.94:id==="human_muscular"?.74:id==="busker_alternative"?.52:.37):values[i]||0)};
});
function fitRig(skeleton,p){
 const [build,waist,hips,height,,,stance]=p.values;
 return skeleton.map(([name,[x,y,z],parent])=>{
  if(p.parts.dog)return [name,[x*(1+.26*build),y*(1+.19*waist),z*(1+.12*build)],parent];
  const leg=/^(Thigh|Knee|Foot)/.test(name);
  const h=y/.766,band=(mid,spread)=>Math.max(0,1-((h-mid)/spread)**2)**2;
  const weight=leg?.109*Math.min(1,Math.max(0,(h-.23)/.44)):name==='Head'?.039:.183;
  const size=1+build*weight+waist*band(1.488,.316)*(leg?.045:.077)+hips*band(1.237,.352)*(leg?.182:.09);
  const gap=Math.max(0,Math.min(1,(1.195-h)/.966));
  const dx=leg?.766*.137*stance*Math.sign(x)*gap*gap*(3-2*gap):0;
  return [name,[x*size+dx,y*(1+height*.09),z*size],parent];
 });
}
export function createWardrobe(lib,data){
 const choices={};
 for(const k of Object.keys(lib.parts)){
  const [key,value]=k.split('/');
  (choices[key]??=(optional.includes(key)?['none']:[])).push(value);
 }
 function validate(p){
  const base=presets.find(b=>b.id===p?.id);
  if(!base||p.version!==1||!Array.isArray(p.palette)||!Array.isArray(p.values))throw Error('Choose a Fuse wardrobe preset.');
  const parts={};
  for(const k of Object.keys(base.parts)){
   const v=p.parts?.[k];if(!choices[k].includes(v))throw Error('Unknown '+k+' choice.');parts[k]=v;
  }
  if(p.palette.length!==base.palette.length||p.palette.some(c=>typeof c!=='string'||!/^[0-9a-f]{6}$/i.test(c)))throw Error('Invalid colours.');
  if(p.values.length!==base.values.length||p.values.some((v,i)=>!Number.isFinite(v)||Math.abs(v)>1||(i===6&&v<0)))throw Error('Invalid fit.');
  return {...base,parts,palette:p.palette.slice(),values:p.values.slice()};
 }
 const linear=s=>s.match(/../g).map(h=>Math.pow(parseInt(h,16)/255,2.2));
 function assemble(input){
  const p=validate(input),dog=!!p.parts.dog,rig=fitRig(lib.rigs[dog?'Terrier':'People'],p),keys=dog?lib.dog:lib.people;
  const dye=p.palette.map(linear),peak=lib.dyes.map(s=>Math.max(...linear(s)));
  const denimPeak=p.parts.legs==="denim"?Math.max(...dye[4]):0;
  const selected=Object.entries(p.parts).filter(([,v])=>v!=='none');
  const parts=selected.map(([k,v])=>lib.parts[k+'/'+v]);
  const sections=selected.map(([slot,item],i)=>({slot,item,indices:parts[i].index[1]/2,vertices:parts[i].bone[1]}));
  const n=parts.reduce((s,a)=>s+a.bone[1],0),m=parts.reduce((s,a)=>s+a.index[1]/2,0);
  const pos=new Float32Array(3*n),norm=new Float32Array(3*n),paint=new Uint8Array(4*n),joints=new Uint8Array(4*n),weights=new Uint8Array(4*n),idx=n<65535?new Uint16Array(m):new Uint32Array(m);
  const targets=keys.map(()=>new Float32Array(3*n));
  let off=0,l=0;
  for(const a of parts){
   const read=(key,C=Uint8Array)=>new C(data,a[key][0],a[key][1]/C.BYTES_PER_ELEMENT);
   pos.set(read('position',Float32Array),off*3);norm.set(read('normal',Float32Array),off*3);
   const indices=read('index',Uint16Array);
   for(let k=0;k<indices.length;k++)idx[l++]=indices[k]+off;
   const pair=a.pair&&read("pair"),bone=read('bone'),rgb=read('paint'),tags=read('dye');
   for(let j=0;j<bone.length;j++){
    const dest=4*(j+off),t=tags[j]-1;
    joints[dest]=bone[j];weights[dest]=paint[dest+3]=255;
    if(pair&&pair[2*j+1]){joints[dest+1]=pair[2*j];weights[dest+1]=pair[2*j+1];weights[dest]-=pair[2*j+1];}
    let mult=dye[t]?Math.max(rgb[4*j],rgb[4*j+1],rgb[4*j+2])/peak[t]:0;
    if(t===4&&a===lib.parts['legs/denim']&&denimPeak&&mult*denimPeak>204){
     const over=mult*denimPeak-204;
     mult=(204+51*over/(51+over))/denimPeak;
    }
    for(let h=0;h<3;h++)paint[dest+h]=dye[t]?Math.min(255,Math.round(mult*dye[t][h])):rgb[4*j+h];
   }
   keys.forEach((k,j)=>{if(a[k]){const d=read(k,Int16Array);for(let h=0;h<d.length;h++)targets[j][3*off+h]=d[h]/100000;}});
   off+=bone.length;
  }
  return {p,keys,rig,pos,norm,paint,joints,weights,idx,targets,sections};
 }
 return {choices,validate,assemble,lib,glb:p=>encode(assemble(p))};
}
export async function openWardrobe(base=new URL('./',import.meta.url)){
 const get=async (file,method)=>{const r=await fetch(new URL(file,base));if(!r.ok)throw Error('Could not load '+file);return r[method]()};
 const [info,body]=await Promise.all([get('library.json','json'),get('parts.bin','arrayBuffer')]);
 const view=new Uint8Array(body);
 const raw=view[0]===31&&view[1]===139?await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():body;
 if(info.byteLength&&raw.byteLength!==info.byteLength)throw Error('Wardrobe parts incomplete. Reload to try again.');
 return createWardrobe(info,raw);
}
function encode({p,keys,rig,pos,norm,paint,joints,weights,idx,targets}){
 const accessors=[],bufferViews=[],chunks=[];let length=0;
 function add(a,type,w,bounds=false,normalized=false){
  const componentType=a instanceof Float32Array?5126:a instanceof Uint8Array?5121:a instanceof Uint16Array?5123:5125;
  const x={bufferView:chunks.length,type,componentType,count:a.length/w};
  if(normalized)x.normalized=true;
  if(bounds){
   x.min=Array(w).fill(Infinity);x.max=Array(w).fill(-Infinity);
   for(let j=0;j<a.length;j++){const i=j%w;x.min[i]=Math.min(x.min[i],a[j]);x.max[i]=Math.max(x.max[i],a[j]);}
  }
  chunks.push(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));bufferViews.push({buffer:0,byteOffset:length,byteLength:a.byteLength});
  length=(length+a.byteLength+3)&~3;return accessors.push(x)-1;
 }
 const material={name:'Fuse cel',doubleSided:true,pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.91},extensions:{KHR_materials_unlit:{}}};
 const primitive={attributes:{POSITION:add(pos,'VEC3',3,true),NORMAL:add(norm,'VEC3',3),COLOR_0:add(paint,'VEC4',4,false,true),JOINTS_0:add(joints,'VEC4',4),WEIGHTS_0:add(weights,'VEC4',4,false,true)},indices:add(idx,'SCALAR',1),material:0,targets:targets.map(t=>({POSITION:add(t,'VEC3',3,true)}))};
 const mesh={name:p.name,primitives:[primitive],extras:{targetNames:keys},weights:p.values};
 const nodes=[],matrices=[],find=name=>rig.findIndex(a=>a[0]===name);
 for(const [name,xyz,parent] of rig){
  const j=find(parent),translation=j<0?xyz:xyz.map((v,h)=>v-rig[j][1][h]);
  if(j>=0)(nodes[j].children??=[]).push(nodes.length);
  nodes.push({name,translation});
  matrices.push(1,0,0,0,0,1,0,0,0,0,1,0,-xyz[0],-xyz[1],-xyz[2],1);
 }
 const skin={name:rig[0][0],skeleton:0,joints:nodes.map((_,i)=>i),inverseBindMatrices:add(new Float32Array(matrices),'MAT4',16)};
 nodes.push({mesh:0,skin:0,name:p.name});
 function clip(name,tracks,duration){
  const channels=[],samplers=[],input=add(new Float32Array([0,.25,.5,.75,1].map(v=>v*duration)),'SCALAR',1,true);
  for(const [bone,axis,amp] of tracks){
   const values=[0,amp,0,-amp,0].flatMap(angle=>[0,1,2].map(i=>i===axis?Math.sin(angle/2):0).concat(Math.cos(angle/2)));
   channels.push({target:{node:find(bone),path:'rotation'},sampler:samplers.length});
   samplers.push({input,output:add(new Float32Array(values),'VEC4',4)});
  }
  return {name,channels,samplers};
 }
 // Four-paw trot. Alternating diagonal pairs with level pads through stance.
 // The paw bones follow the bent upper leg in its local frame.
 function trot(){
  const channels=[],samplers=[],duration=.72,steps=24;
  const phases=Array.from({length:steps+1},(_,i)=>i*2*Math.PI/steps);
  const input=add(new Float32Array(phases.map(t=>duration*t/(2*Math.PI))),'SCALAR',1,true);
  function track(bone,path,data){
   const rot=path==='rotation';
   channels.push({target:{node:find(bone),path},sampler:samplers.length});
   samplers.push({input,output:add(new Float32Array(data.flat()),rot?'VEC4':'VEC3',rot?4:3)});
  }
  const pitch=a=>[Math.sin(a/2),0,0,Math.cos(a/2)];
  const root=rig[find('Spine')][1],scale=root[1]/.322;
  const bob=t=>.005*scale*Math.cos(2*t);
  track('Spine','translation',phases.map(t=>[root[0],root[1]+bob(t),root[2]]));
  for(const end of ['Front','Hind'])for(const side of ['L','R']){
   const name=end+side,paw=end+'Paw'+side,fore=end==='Front';
   const length=rig[find(name)][1][1]-rig[find(paw)][1][1];
   const top=[],foot=[],local=[];
   for(const t of phases){
    const a=t+(fore===(side==='L')?0:Math.PI);
    const swing=Math.max(0,-Math.sin(a))**2;
    const dz=.063*scale*Math.asin(.965*Math.cos(a))/Math.asin(.965);
    const dy=-length-bob(t)+.038*scale*swing;
    const alpha=-Math.atan2(dz,-dy)+(fore?-.19:.19)*swing;
    top.push(pitch(alpha));
    foot.push(pitch(-alpha+(fore?-.23:.23)*swing));
    local.push([0,dy*Math.cos(alpha)+dz*Math.sin(alpha),dz*Math.cos(alpha)-dy*Math.sin(alpha)]);
   }
   track(name,'rotation',top);track(paw,'rotation',foot);track(paw,'translation',local);
  }
  track('Skull','rotation',phases.map(t=>pitch(.026*Math.sin(2*t))));
  track('Tail','rotation',phases.map(t=>[0,0,Math.sin(.19*Math.sin(t)),Math.cos(.19*Math.sin(t))]));
  for(const side of ['L','R'])track('Ear'+side,'rotation',phases.map(t=>pitch(.104*Math.sin(2*t-.8))));
  return {name:'Trot',channels,samplers};
 }

 // Walk in place. Plant the feet against the moving ground, solve thigh and
 // knee flexion in the sagittal plane and counter-rotate the level ankle.
 function walk(){
  const n=40,times=Array.from({length:n+1},(_,i)=>i/n);
  const input=add(new Float32Array(times.map(x=>x*1.12)),'SCALAR',1,true),channels=[],samplers=[];
  const at=name=>rig[find(name)][1],root=at('Hips'),scale=root[1]/.93,pi=Math.PI;
  const sink=t=>scale*(.024+.046*Math.cos(2*pi*t)**2);
  const track=(bone,path,fn)=>{
   const values=new Float32Array(times.flatMap(fn)),rot=path==='rotation';
   channels.push({target:{node:find(bone),path},sampler:samplers.length});
   samplers.push({input,output:add(values,rot?'VEC4':'VEC3',rot?4:3)});
  };
  const turn=(name,axis,fn)=>track(name,'rotation',t=>{
   const angle=fn(t)/2,q=[0,0,0,Math.cos(angle)];q[axis]=Math.sin(angle);return q;
  });
  track('Hips','translation',t=>[root[0],root[1]-sink(t),root[2]]);
  for(const side of ['L','R']){
   const u=at('Thigh'+side),v=at('Knee'+side),w=at('Foot'+side),sign=side==='L'?1:-1;
   const a=Math.hypot(u[1]-v[1],u[2]-v[2]),b=Math.hypot(v[1]-w[1],v[2]-w[2]);
   const ab=Math.atan2(v[2]-u[2],u[1]-v[1]),bc=Math.atan2(w[2]-v[2],v[1]-w[1]);
   const solve=t=>{
    const s=(t*2+(side==='L'?0:1))%2,phase=Math.max(0,s-1);
    const dz=.256*scale*(1-2*s+4*phase**2*(3-2*phase));
    const y=u[1]-w[1]-sink(t)-.108*scale*Math.sin(phase*pi)**2,z=w[2]-u[2]+dz;
    const angle=Math.acos(Math.min(1,Math.max(-1,(y*y+z*z-a*a-b*b)/(2*a*b))));
    const thigh=ab-Math.atan2(z,y)-Math.atan2(b*Math.sin(angle),a+b*Math.cos(angle));
    const knee=angle+bc-ab;
    return [thigh,knee,-knee-thigh];
   };
   ['Thigh','Knee','Foot'].forEach((joint,i)=>turn(joint+side,0,t=>solve(t)[i]));
   turn('Arm'+side,0,t=>sign*.30*Math.cos(2*pi*t-.08));
   turn('Elbow'+side,0,t=>-.22+sign*.15*Math.cos(2*pi*t-.38));
   turn('Hand'+side,0,t=>sign*.08*Math.cos(2*pi*t-.75));
  }
  turn('Chest',1,t=>-.085*Math.cos(2*pi*t));
  turn('Head',1,t=>.072*Math.cos(2*pi*t+.32));
  return {name:'Walk',channels,samplers};
 }
 const animations=p.parts.dog?[clip('Wag',[['Tail',1,.58],['Skull',2,.067],['EarL',0,.15],['EarR',0,-.15]],1.25),trot()]:[clip('Idle',[['Head',1,.12],['Chest',0,.021],['ArmR',2,.039],['ArmL',2,-.039]],4),walk()];
 const doc={asset:{version:'2.0',generator:'Fuse Wardrobe 1',copyright:'AceMedia. Credit Fuse Quest by AceMedia for game use. Character artwork and names retained by AceMedia.'},extensionsUsed:['KHR_materials_unlit'],scene:0,scenes:[{nodes:[0,rig.length]}],nodes,meshes:[mesh],skins:[skin],animations,materials:[material],accessors,bufferViews,buffers:[{byteLength:length}],extras:{fuseWardrobe:p}};
 const json=new TextEncoder().encode(JSON.stringify(doc)),n=(json.length+3)&~3,data=new Uint8Array(n+28+length);
 data.set(new Uint8Array(new Uint32Array([0x46546c67,2,data.length,n,0x4e4f534a]).buffer));data.fill(32,20,20+n);data.set(json,20);
 data.set(new Uint8Array(new Uint32Array([length,0x004e4942]).buffer),20+n);
 chunks.forEach((a,i)=>data.set(a,28+n+bufferViews[i].byteOffset));return data;
}
