// FBX 7400 binary, uncompressed little-endian arrays and 32-bit node offsets.
function binary(tree) {
 const utf=new TextEncoder(), chunks=[];
 let offset=0;
 function put(bytes){chunks.push(bytes);offset+=bytes.length}
 function scalar(type,value){
  const size={D:8,L:8,I:4}[type], bytes=new Uint8Array(1+size), view=new DataView(bytes.buffer);
  bytes[0]=type.charCodeAt(0);
  if(type==='L')view.setBigInt64(1,value,true);
  else if(type==='D')view.setFloat64(1,value,true);
  else view.setInt32(1,value,true);
  put(bytes);
 }
 function prop(v){
  if(typeof v==='bigint')return scalar('L',v);
  if(typeof v==='number')return scalar('I',v);
  if(v.double!==undefined)return scalar('D',v.double);
  const raw=v instanceof Uint8Array,str=typeof v==='string', type=raw?'R':str?'S':v instanceof Int32Array?'i':'d';
  const bytes=str?utf.encode(v):new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
  const h=new Uint8Array(str||raw?5:13), data=new DataView(h.buffer);
  h[0]=type.charCodeAt(0);
  if(!str&&!raw)data.setUint32(1,v.length,true);
  data.setUint32(h.length-4,bytes.length,true);
  put(h);put(bytes);
 }
 function node([key,values,children]){
  const name=utf.encode(key), h=new Uint8Array(13), data=new DataView(h.buffer);
  h[12]=name.length;put(h);put(name);
  const start=offset;
  values.forEach(prop);
  data.setUint32(4,values.length,true);
  data.setUint32(8,offset-start,true);
  if(children){children.forEach(node);put(new Uint8Array(13))}
  data.setUint32(0,offset,true);
 }
 put(utf.encode('Kaydara FBX Binary  \0\x1a\0'));
 put(Uint8Array.of(232,28,0,0));
 tree.forEach(node);put(new Uint8Array(13));
 put(Uint8Array.of(250,188,171,9,208,200,212,102,177,118,251,131,28,247,38,126));
 put(new Uint8Array(4+16-(offset+4)%16));
 put(Uint8Array.of(232,28,0,0));put(new Uint8Array(120));
 put(Uint8Array.of(248,90,140,106,222,245,217,126,236,233,12,227,117,143,41,11));
 const out=new Uint8Array(offset);let cursor=0;
 for(const chunk of chunks){out.set(chunk,cursor);cursor+=chunk.length}
 return out;
}

export function fbx({pos,norm,paint,idx,joints,weights,rig,atlas,name='Character'}){
 const leaf=(k,...v)=>[k,v], group=(k,...children)=>[k,[],children];
 const double=value=>({double:value}), cm=v=>100*v;
 const axis=(k,v)=>leaf('P',k,'int','Integer','',v);
 const globals=group('GlobalSettings',leaf('Version',1000),group('Properties70',
  axis('UpAxis',1),axis('UpAxisSign',1),axis('FrontAxis',2),axis('FrontAxisSign',-1),
  axis('CoordAxis',0),axis('CoordAxisSign',1),leaf('P','UnitScaleFactor','double','Number','',double(1))));
 const objects=[],connections=[];
 function add(kind,id,label,type,...children){
  objects.push([kind,[id,label+'\0\x01'+kind,type],children]);
 }
 const link=(child,parent)=>connections.push(leaf('C','OO',child,parent));
 const model=(id,label,type,xyz)=>add('Model',id,label,type,leaf('Version',232),
  group('Properties70',leaf('P','Lcl Translation','Lcl Translation','','A',...xyz.map(double))),
  leaf('Culling','CullingOff'));
 const layer=(type,label,field,data)=>[type,[0],[leaf('Version',101),leaf('Name',label),
  leaf('MappingInformationType','ByVertice'),leaf('ReferenceInformationType','Direct'),leaf(field,data)]];
 const normal='LayerElementNormal',color='LayerElementColor';
 const layers=[normal,color],extra=[];
 if(atlas){
  const material='LayerElementMaterial',uv='LayerElementUV';
  layers.push(material,uv);
  extra.push([uv,[0],[leaf('Version',101),leaf('Name','UVMap'),leaf('MappingInformationType','ByPolygonVertex'),
   leaf('ReferenceInformationType','IndexToDirect'),leaf('UV',atlas.uv),leaf('UVIndex',Int32Array.from(idx,(_,i)=>i))]],
   [material,[0],[leaf('Version',101),leaf('Name',''),leaf('MappingInformationType','AllSame'),
    leaf('ReferenceInformationType','IndexToDirect'),leaf('Materials',Int32Array.of(0))]]);
  add('Material',5n,'Wardrobe','',leaf('Version',102),leaf('ShadingModel','phong'),leaf('MultiLayer',0),
   group('Properties70',leaf('P','DiffuseColor','Color','','A',double(1),double(1),double(1)),leaf('P','DiffuseFactor','Number','','A',double(1))));
  add('Video',6n,atlas.file,'Clip',leaf('Type','Clip'),leaf('Filename',atlas.file),leaf('RelativeFilename',atlas.file),leaf('Content',atlas.png));
  add('Texture',7n,'BaseColour','',leaf('Type','TextureVideoClip'),leaf('Version',202),
   leaf('TextureName','BaseColour\0\x01Texture'),group('Properties70',leaf('P','UVSet','KString','','','UVMap')),
   leaf('Media',atlas.file+'\0\x01Video'),leaf('FileName',atlas.file),leaf('RelativeFilename',atlas.file),
   leaf('ModelUVTranslation',double(0),double(0)),leaf('ModelUVScaling',double(1),double(1)),leaf('Texture_Alpha_Source','None'),leaf('Cropping',0,0,0,0));
  link(5n,2n);link(6n,7n);connections.push(leaf('C','OP',7n,5n,'DiffuseColor'));
 }
 add('Geometry',1n,name,'Mesh',leaf('GeometryVersion',124),
  leaf('Vertices',Float64Array.from(pos,cm)),leaf('PolygonVertexIndex',Int32Array.from(idx,(x,i)=>i%3===2?~x:x)),
  layer(normal,'','Normals',Float64Array.from(norm)),
  layer(color,'Color','Colors',Float64Array.from(paint,v=>v/255)),
  ...extra,['Layer',[0],[leaf('Version',100),...layers.map(k=>group('LayerElement',leaf('Type',k),leaf('TypedIndex',0)))]]);
 model(2n,name,'Mesh',[0,0,0]);link(1n,2n);link(2n,0n);
 add('Deformer',3n,'Skin','Skin',leaf('Version',101),leaf('Link_DeformAcuracy',double(50)));link(3n,1n);
 const matrix=([x,y,z])=>Float64Array.of(1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1);
 const pose=(id,xyz)=>group('PoseNode',leaf('Node',id),leaf('Matrix',matrix(xyz)));
 const poses=[pose(2n,[0,0,0])];
 const bones=rig.map(([label,xyz,parent],i)=>({label,xyz:xyz.map(cm),parent,id:BigInt(10+3*i),indices:[],values:[]}));
 for(let i=0;i<weights.length;i++){
  if(!weights[i])continue;
  const b=bones[joints[i]];
  b.indices.push(i>>2);b.values.push(weights[i]/255);
 }
 for(const {label,xyz,parent,id,indices,values} of bones){
  const p=bones.find(b=>b.label===parent);
  model(id,label,'LimbNode',xyz.map((v,i)=>v-(p?.xyz[i]??0)));link(id,p?.id??0n);
  add('NodeAttribute',id+1n,label,'LimbNode',leaf('TypeFlags','Skeleton'));link(id+1n,id);
  // Mesh bind is identity. Transform is mesh bind relative to the joint.
  add('Deformer',id+2n,label,'Cluster',leaf('Version',100),leaf('Indexes',Int32Array.from(indices)),
   leaf('Weights',Float64Array.from(values)),leaf('Transform',matrix(xyz.map(v=>-v))),leaf('TransformLink',matrix(xyz)));
  link(id+2n,3n);link(id,id+2n);poses.push(pose(id,xyz));
 }
 add('Pose',4n,'BindPose','BindPose',leaf('Type','BindPose'),leaf('Version',100),leaf('NbPoseNodes',poses.length),...poses);
 const counts=new Map();
 for(const [kind] of objects)counts.set(kind,(counts.get(kind)||0)+1);
 // Use the deterministic timestamp, file ID and matching footer convention
 // of Blender's binary 7.4 writer. Strict readers require a scene document.
 const creator=leaf('Creator','Fuse Wardrobe');
 const scene=['SceneInfo',['GlobalInfo\0\x01SceneInfo','UserData'],[
  leaf('Type','UserData'),leaf('Version',100),
  group('MetaData',leaf('Version',100),leaf('Title',name),leaf('Subject','Fuse Quest'),leaf('Author','AceMedia'),
   leaf('Keywords',''),leaf('Revision',''),leaf('Comment','')),group('Properties70')]];
 const document=['Document',[1000000n,'Scene','Scene'],[
  group('Properties70',leaf('P','SourceObject','object','',''),leaf('P','ActiveAnimStackName','KString','','','')),
  leaf('RootNode',0n)]];
 return binary([group('FBXHeaderExtension',leaf('FBXHeaderVersion',1003),leaf('FBXVersion',7400),leaf('EncryptionType',0),
   group('CreationTimeStamp',leaf('Version',1000),leaf('Year',1970),leaf('Month',1),leaf('Day',1),leaf('Hour',10),
    leaf('Minute',0),leaf('Second',0),leaf('Millisecond',0)),creator,scene),
  leaf('FileId',Uint8Array.of(40,179,42,235,182,36,204,194,191,200,176,42,169,43,252,241)),
  leaf('CreationTime','1970-01-01 10:00:00:000'),creator,globals,
  group('Documents',leaf('Count',1),document),group('References'),
  group('Definitions',leaf('Version',100),leaf('Count',objects.length+1),
   ['ObjectType',['GlobalSettings'],[leaf('Count',1)]],
   ...Array.from(counts,([k,count])=>['ObjectType',[k],[leaf('Count',count)]])),
  group('Objects',...objects),group('Connections',...connections)]);
}
