const ART_CREDIT="Fuse Quest wardrobe artwork \u00a9 AceMedia\nYou may use the models and your customised variations in games with the following credit.\nFuse Quest by AceMedia \u00b7 https://fuse.acemedia.ninja/wardrobe/\nAceMedia retains ownership of the character artwork and original character names.\nNo endorsement by any artist or brand is implied.\nThe engine and editor code are distributed separately under the MIT licence in ENGINE-LICENCE.txt.\n";
import {openWardrobe,presets,colours} from './wardrobe.js?v=3';
const $=id=>document.getElementById(id);
const q=new URLSearchParams(location.search);
const list=presets;
const copy=p=>JSON.parse(JSON.stringify(p));
let api,engine,entry,history=[],section='Outfit',angle=0,portrait=false,moving=-1,stamp=0,locks=new Set(),timer,box;
const status=t=>$('status').textContent=t;
const title=s=>s[0].toUpperCase()+s.slice(1);
const names={kit:'Accessories',eyes:'Glasses',ink:'Tattoos',paint:'Face paint',liner:'Eye makeup',back:'Back piece',ears:'Earrings',legs:'Bottoms',face:'Face',shoes:'Footwear',tail:'Tail',jacket:'Top'};
const values={iceman:'Iceman',ozzy:'Terrier',crossed:'Stowed pair',midland:'Midland radio',blade:'Prosthetic leg',cutoff:'Denim cut-off',wrap:'Headscarf',phones:'Headphones'};
const group=()=>entry.parts.dog?{Companion:['collar'],Fit:api.lib.dog}:{Outfit:['jacket','legs','shoes','kit','back','tail'],Face:['face','hair','beard','moustache','ears','eyes'],Makeup:['liner','paint','ink'],Fit:api.lib.people,Colour:colours};
function remember(){history.push(copy(entry));if(history.length>35)history.shift()}
function camera(){
 if(!engine||!box)return;
 const c=$('view'),w=c.clientWidth/c.clientHeight,h=box.max[1]-box.min[1];
 const dog=!!entry.parts.dog,y=portrait?h*(dog?.79:.868):h*.505,z=portrait&&dog?.29:0;
 const size=portrait?h*(dog?.88:.46):Math.max(h*1.37,(dog?1.12:.93)/w);
 engine.setCamera({position:[4*Math.sin(angle),y+.21,z+4*Math.cos(angle)],target:[0,y,z],up:[0,1,0],projection:'orthographic',orthoHeight:size,near:.02,far:12});
 engine.redraw();
}
function download(data,type,ext,id=entry.id){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=id+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function refresh(redraw=true){
 $('name').textContent=entry.name;$('count').textContent='LOOK '+String(list.findIndex(p=>p.id===entry.id)+1).padStart(2,'0')+' / '+list.length;
 $('person').value=entry.id;$('undo').disabled=!history.length;
 if(!redraw)return;
 clearTimeout(timer);const ticket=++stamp;
 timer=setTimeout(async()=>{
  if(!engine)return;
  try{
   const facts=await engine.load(api.glb(entry),{format:'glb',name:entry.id+'.glb',frame:false});
   if(ticket!==stamp)return;
   box=facts.bounds;camera();if(moving>=0)engine.play(moving);
   status('');$('view').ariaLabel=entry.name+' in 3D. Drag to turn, or use the turn buttons.';
  }catch(e){if(ticket===stamp){status('Preview unavailable. Downloads still work.');console.error(e)}}
 },45);
}
function controls(){
 const tabs=group();if(!tabs[section])section=Object.keys(tabs)[0];
 $('tabs').replaceChildren();$('inputs').replaceChildren();
 for(const name of Object.keys(tabs)){
  const b=document.createElement('button');b.textContent=name;b.setAttribute('aria-pressed',String(section===name));
  b.onclick=()=>{section=name;controls();$('tabs').querySelector('[aria-pressed=true]').focus()};
  $('tabs').append(b);
 }
 tabs[section].forEach((k,i)=>{
  const fit=section==='Fit',dye=section==='Colour',label=names[k]||title(k);
  const row=document.createElement('div');row.className='row';
  const text=document.createElement('label');text.htmlFor='v-'+k;text.textContent=label;
  const input=document.createElement(fit||dye?'input':'select');input.id=text.htmlFor;
  if(fit){input.type='range';input.min=k==='Stance'?0:-1;input.max=1;input.step=.01;input.value=entry.values[i]}
  else if(dye){input.type='color';input.value='#'+entry.palette[i]}
  else{for(const v of api.choices[k])input.add(new Option(values[v]||title(v),v));input.value=entry.parts[k]}
  let pending=false;
  input.oninput=()=>{if(!pending)remember();pending=true;
   if(fit)entry.values[i]=Number(input.value);else if(dye)entry.palette[i]=input.value.slice(1);else entry.parts[k]=input.value;
   refresh();
  };
  input.onchange=()=>{pending=false};
  const wrap=document.createElement('label');wrap.className='lock';const check=document.createElement('input');check.type='checkbox';check.checked=locks.has(k);check.ariaLabel='Lock '+label+' when shuffling';
  check.onchange=()=>check.checked?locks.add(k):locks.delete(k);wrap.append(check,'Lock');
  row.append(text,input,wrap);$('inputs').append(row);
 });
}
function choose(p,record=true){
 if(entry&&record)remember();entry=copy(p);
 angle=entry.parts.dog?-.95:0;controls();refresh();
}
function run(){
 if(location.pathname.startsWith("/wardrobe/"))$("bundle").hidden=false;
 list.forEach(p=>$('person').add(new Option(p.name,p.id)));
 $('person').onchange=()=>choose(list.find(p=>p.id===$('person').value));
 for(const [id,d] of [['prev',-1],['next',1]])$(id).onclick=()=>choose(list[($('person').selectedIndex+d+list.length)%list.length]);
 $('undo').onclick=()=>{if(history.length)choose(history.pop(),false)};
 $('reset').onclick=()=>choose(list.find(p=>p.id===entry.id));
 $('random').onclick=()=>{
  remember();const pick=a=>a[Math.floor(Math.random()*a.length)];
  group()[section].forEach((k,i)=>{
   if(locks.has(k))return;
   if(section==='Fit')entry.values[i]=Math.round(k==='Stance'?100*Math.random():200*Math.random()-100)/100;
   else if(section==='Colour')entry.palette[i]=pick(presets.filter(p=>p.palette.length)).palette[i];
   else entry.parts[k]=pick(api.choices[k]);
  });controls();refresh();
 };
 setupExports();
 $('preset').onclick=()=>download(JSON.stringify(entry,null,2),'application/json','.json');
 $('open').onclick=()=>$('file').click();
 $('file').onchange=async()=>{
  const file=$('file').files[0];if(!file)return;
  try{if(file.size>8192)throw Error();const p=api.validate(JSON.parse(await file.text()));choose(p)}
  catch{status('Choose a valid Fuse preset.')}finally{$('file').value=''}
 };
 $('zoom').onclick=()=>{portrait=!portrait;$('zoom').textContent=portrait?'Full body':'Portrait';camera()};
 $('left').onclick=()=>{angle-=Math.PI/4;camera()};$('right').onclick=()=>{angle+=Math.PI/4;camera()};
 $('motion').onclick=()=>{if(!engine||!box)return;moving=moving===1?-1:moving+1;$('motion').textContent=moving===1?'Pause':moving===0?(entry.parts.dog?'Trot':'Walk'):'Play idle';if(moving>=0)engine.play(moving);else engine.pause()};
 const canvas=$('view');let x=null;
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);x=e.clientX};
 canvas.onpointermove=e=>{if(x!==null){angle+=(x-e.clientX)*.012;x=e.clientX;camera()}};
 canvas.onlostpointercapture=()=>{x=null};
 new ResizeObserver(()=>{if(engine){engine.resize();camera()}}).observe(canvas);
 let start=list.find(p=>p.id===q.get('look'))||list[0];
 choose(start);
}
try{
 api=await openWardrobe();run();
 try{
  engine=await window.FuseEngine.create($('view'),{alpha:true,warm:false,maxPixelRatio:1.65});
  engine.setWorld({type:'colour',colour:[1,1,1],strength:1,visible:false});
  engine.setMode('preview');engine.start();refresh();
 }catch(e){status('3D needs WebGL2. Downloads still work.');console.error(e)}
}catch(e){status('Wardrobe unavailable. Reload to try again.');console.error(e)}

function setupExports(){
 const menu=$('exports'),trigger=$('model'),save=$('saveModels'),note=$('exportNote');
 const boxes=[...menu.querySelectorAll('input')];
 const selected=()=>boxes.filter(b=>b.checked).map(b=>b.value);
 let worker;
 function update(){
  const names=selected();
  $('all').textContent=names.length===boxes.length?'Clear all':'Select all';
  save.textContent=names.length>1?'↓ Download ZIP · '+names.length+' formats':names[0]==='obj'?'↓ Download OBJ package (.zip)':names.length?'↓ Download '+names[0].toUpperCase():'Select a format';
  save.disabled=!names.length||!!worker;
  note.textContent=names.includes('obj')?'Unzip first. Keep OBJ, MTL and PNG together.':names.length>1?'Includes the preset and artwork terms.':'';
 }
 function position(){
  const r=trigger.getBoundingClientRect();
  menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,r.left))+'px';
  menu.style.top=Math.max(8,Math.min(innerHeight-menu.offsetHeight-8,r.top-menu.offsetHeight-5))+'px';
 }
 trigger.onclick=()=>{
  $('chosen').textContent=entry.name;update();menu.showModal();position();
  trigger.setAttribute('aria-expanded','true');
  addEventListener('resize',position);
 };
 menu.onclose=()=>{
  worker?.terminate();worker=null;removeEventListener('resize',position);
  trigger.setAttribute('aria-expanded','false');trigger.focus({preventScroll:true});
 };
 $('dismiss').onclick=()=>menu.close();
 menu.onclick=e=>{
  const r=menu.getBoundingClientRect();
  if(e.target===menu&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))menu.close();
 };
 $('formats').onchange=update;
 $('all').onclick=()=>{
  const all=selected().length!==boxes.length;
  boxes.forEach(b=>b.checked=all);update();
 };
 save.onclick=()=>{
  const p=copy(entry),formats=selected();
  if(!formats.length||worker)return;
  if(formats.length===1&&formats[0]==='glb'){
   download(api.glb(p),'model/gltf-binary','.glb',p.id);menu.close();return;
  }
  function busy(value){boxes.forEach(b=>b.disabled=value);$('all').disabled=save.disabled=value}
  function fail(error){
   console.error(error);worker?.terminate();worker=null;busy(false);update();
   note.textContent='Export failed. Try fewer formats or download GLB.';
  }
  try{
   busy(true);note.textContent='Preparing model…';
   worker=new Worker(new URL('./export-worker.js?v=3',import.meta.url),{type:'module'});
   worker.onerror=fail;
   worker.onmessage=({data})=>{
    if(data.error)return fail(data.error);
    if(data.progress){note.textContent='Preparing '+data.progress.toUpperCase()+'…';return}
    download(data.blob,data.blob.type,'.'+data.ext,p.id);menu.close();
   };
   const mesh=api.assemble(p);
   const glb=formats.some(f=>f==='glb'||f==='gltf')?api.glb(p):null;
   worker.postMessage({formats,mesh,glb,credit:ART_CREDIT});
  }catch(error){fail(error)}
 };
 menu.addEventListener('close',()=>{boxes.forEach(b=>b.disabled=false);$('all').disabled=false});
}
