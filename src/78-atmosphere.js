// A transparent layer over the resolved colour, before the sky, grading and overlays.
// Distances are in radii or half the longer edge. Depth comes from the same camera sample.
PROGRAMS.atmosphere = [FULL,FULLFRAG(`
uniform sampler2D uGround;
uniform mat4 uLocal;
uniform vec4 uLens,uAir;
uniform vec3 uSun;
uniform vec2 uExtent;
uniform float uFlat,uDrift;
float hashAir(vec3 p){
 p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
float noiseAir(vec3 p){
 vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 vec3 x=vec3(1,0,0),y=x.zxy,z=x.yzx;
 return mix(mix(mix(hashAir(i),hashAir(i+x),f.x),mix(hashAir(i+y),hashAir(i+y+x),f.x),f.y),
            mix(mix(hashAir(i+z),hashAir(i+z+x),f.x),mix(hashAir(i+z+y),hashAir(i+z+y+x),f.x),f.y),f.z);
}
float vapour(vec3 p){
 float n=0.,a=.52;
 for(int i=0;i<5;i++){
  n+=a*noiseAir(p);p=p.yzx*2.09+vec3(2.3,7.1,5.8);a*=.5;
 }
 return n;
}
vec2 shell(vec3 p,vec3 d,float r){
 float b=dot(p,d);vec3 closest=p-b*d;
 float k=r*r-dot(closest,closest);
 if(k<0.)return vec2(1.,-1.);
 float h=sqrt(k);return vec2(-b-h,-b+h);
}
void main(){
 vec2 xy=uLens.zw+(vUv*2.-1.)*uLens.xy;
 vec3 p=(uLocal*vec4(xy*uFlat,0,1)).xyz;
 vec3 v=mat3(uLocal)*vec3(xy*(1.-uFlat),-1.);
 float scale=length(v);vec3 d=v/scale;
 float z=abs(texture(uGround,vUv).w),limit=z>0.?z*scale:1e8;
 float top=uAir.z,cloud=top*.63;
 bool roundWorld=uExtent.x==0.;
 float enter,leave,hit=-1.;
 if(roundWorld){
  vec2 path=shell(p,d,1.+top);enter=max(0.,path.x);leave=min(limit,path.y);
  vec2 band=shell(p,d,1.+cloud);if(band.y>=band.x)hit=band.x>=0.?band.x:band.y;
 }else{
  vec3 ext=vec3(uExtent.x,top,uExtent.y);
  vec3 inv=1./mix(d,vec3(1e-8),lessThan(abs(d),vec3(1e-8)));
  vec3 a=(-ext-p)*inv,b=(ext-p)*inv,l=min(a,b),h=max(a,b);
  enter=max(0.,max(l.x,max(l.y,l.z)));leave=min(limit,min(h.x,min(h.y,h.z)));
  if(abs(d.y)>1e-7)hit=(cloud-p.y)/d.y;
 }
 if(leave<=enter)discard;
 vec3 mid=p+d*((enter+leave)*.5),up=roundWorld?normalize(mid):vec3(0,1,0);
 float day=.18+.82*smoothstep(-.34,.64,dot(up,uSun));
 float height=roundWorld?length(mid)-1.:mid.y;
 float mu=dot(d,uSun),phase=.75*(1.+mu*mu);
 float edge=roundWorld?1.:1.-smoothstep(.75,1.,max(abs(mid.x)/uExtent.x,abs(mid.z)/uExtent.y));
 float optical=.42*uAir.x*edge*(leave-enter)/top*exp(-3.*max(0.,height)/top);
 float haze=1.-exp(-optical);
 vec3 blue=vec3(.17,.49,1.)*phase+vec3(1.,.75,.45)*pow(max(mu,0.),18.);
 vec3 rgb=blue*day*haze;float alpha=haze;
 if(uAir.y>0.&&hit>=enter&&hit<=leave){
  vec3 q=p+hit*d,normal=roundWorld?normalize(q):up;
  float angle=uDrift,cs=cos(angle),sn=sin(angle);
  if(roundWorld)q.xz=mat2(cs,sn,-sn,cs)*q.xz;else q.x+=angle;
  vec3 t=q*6.5+vec3(uAir.w,0.,0.);
  float n=vapour(t);
  float threshold=.72-.47*uAir.y;
  float coverage=smoothstep(threshold,threshold+.13,n)*smoothstep(0.,.1,uAir.y);
  float soft=roundWorld?smoothstep(0.,.16,abs(dot(normal,d))):edge;
  float a=.92*coverage*soft;
  float light=.32+.68*max(0.,dot(normal,uSun));
  vec3 white=mix(vec3(.52,.64,.81),vec3(1.12,1.12,1.1),smoothstep(threshold,threshold+.25,n))*light;
  rgb=mix(rgb,white,a);alpha+=a*(1.-alpha);
 }
 o=vec4(rgb,alpha);
}`)];

// Transform the camera on the CPU before converting to floats. The local Y
// direction on flat ground follows its winding, even on a wall or ceiling.
function airFrame(layer,world,cam) {
 const m=M.mul(M.inv(world),cam.m),local=m.slice(),{centre,up,reach,round}=layer;
 const [axis,sign]=up;
 for(let i=0;i<4;i++)for(let j=0;j<3;j++){
  const k=round?j:(axis+[1,0,2][j])%3;
  local[4*i+j]=(m[4*i+k]-(i===3?centre[k]:0))*(j===1&&!round?sign:1)/reach;
 }
 return local;
}

Object.assign(Engine.prototype,{
 setAtmospheres(layers=[]) {
  const flat=this.opened();
  if(!Array.isArray(layers)||layers.some(l=>!l||typeof l!=="object"||Array.isArray(l)))throw unsure('Give a list of atmospheres.');
  flat.air=layers.map(({node,round=true,centre=[0,0,0],up=[1,1],radius,half,haze=1,clouds=0,top=.16,seed=0})=>{
   const reach=round?radius:Array.isArray(half)&&half.length===2?Math.max(...half):0;
   if(typeof round!=="boolean"||!Array.isArray(centre)||centre.length!==3||!centre.every(Number.isFinite)||!(reach>0&&Number.isFinite(reach))||
      !Array.isArray(up)||up.length!==2||![0,1,2].includes(up[0])||![1,-1].includes(up[1])||
      (!round&&(!Array.isArray(half)||half.length!==2||!half.every(n=>n>0&&Number.isFinite(n))))||
      ![haze,clouds,top,seed].every(Number.isFinite)||top<=0||top>1||haze<0||haze>1||clouds<0||clouds>1)throw unsure('Check the size and density of the atmosphere.');
   return {node:findIn(flat.model.nodes,node,'node'),round,centre:centre.slice(),up:up.slice(),reach,extent:round?[0,0]:half.map(v=>v/reach),air:[haze,clouds,top,(seed%8191)*.071]};
  }).filter(l=>l.air[0]||l.air[1]);
  flat.airTime=0;this.touch();
 },
 setAtmosphereTime(seconds) {
  if(!Number.isFinite(seconds))throw unsure('Atmosphere time is measured in seconds.');
  const flat=this.flat;
  if(!flat?.air?.length||flat.airTime===seconds)return;
  flat.airTime=seconds;this.touch();
 },
 drawAtmospheres(F,end,cam) {
  const {gl,g,flat}=this;
  const visible=flat.air.filter(l=>!flat.model.nodes[l.node]?.gone&&!flat.hides(l.node)).map(l=>{
   const world=flat.world[l.node],centre=M.point(world,l.centre);
   return {l,world,distance:V.len(V.sub(cam.eye,centre))};
  }).sort((a,b)=>b.distance-a.distance);
  if(!visible.length)return;
  g.flat(F.res,F.w,F.h);
  gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const q=g.use('atmosphere');
  const sun=this.lamps.find(light=>light.type===0&&lum(light.rgb)>0)?.z||[.48,.74,.46];
  for(const {l,world} of visible){
   const [axis,sign]=l.up;
   const localSun=[0,1,2].map(j=>{
    const k=4*(l.round?j:(axis+[1,0,2][j])%3);
    return V.dot(world.slice(k,k+3),sun)*(j===1&&!l.round?sign:1);
   });
   g.set(q,{uGround:F.geoT,uLocal:airFrame(l,world,cam),uFlat:end.uFlat,uLens:end.uLens,
    uSun:V.norm(localSun),uAir:l.air,uExtent:l.extent,uDrift:flat.airTime*.012});
   g.tri();
  }
  gl.disable(gl.BLEND);
 }
});
