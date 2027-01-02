// ---- shaders. The fullscreen triangle, the pass order and the ordered dither follow quest.js, our game engine; the rest is new.
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp usampler2D; precision highp sampler2DArrayShadow; precision highp sampler3D;
#define PI 3.14159265359
`;
// What a scene uses. The path tracer is built with only that, because Windows takes many seconds over the whole of it.
const PARTS = ['ENV', 'SUN', 'AREA', 'BALL', 'TRI', 'TREE', 'PICS', 'BUMP', 'SEE', 'GLASS', 'COAT', 'SKIN', 'BARE', 'FLOOR', 'LENS', 'PANO', 'FOG', 'SMOKE', 'HOLD', 'CATCH', 'SHEEN', 'SEEN', 'PASS', 'BLUR'];
const HEAVY = ['FOG', 'SMOKE', 'SHEEN', 'GLASS', 'COAT', 'SKIN', 'BUMP', 'LENS', 'TRI'], GUESS = ['ENV', 'AREA', 'PICS', 'FLOOR'], STEER = ['PICS', 'BUMP', 'SEE', 'GLASS', 'BARE', 'FLOOR', 'LENS', 'PANO', 'PASS', 'HOLD']; // slow to compile, likely wanted, wanted by the guide
const RARE = PARTS.slice(PARTS.indexOf('FOG')); // fog and the like are only ever built for a picture that has them, and never lent to one that has not
const made = (kind, on) => kind + ':' + PARTS.filter(p => on.includes(p) && (kind === 'trace' || STEER.includes(p))).join(',');
// the source with a rare part's own lines left out, unless it is wanted
const trim = (src, on) => on ? src.replace(/\/\*([A-Z ]+)\*\/[^]*?\/\*-\*\//g, (all, p) => (p.startsWith('NOT ') ? !on.includes(p.slice(4)) : p.split(' ').some(q => on.includes(q))) ? all : '') : src;
const partsOf = on => PARTS.map(p => `const bool ${p}=${!on || on.includes(p)};\n`).join('');
const FULL = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const UNPACK = `
vec3 unDir(uint p){ vec2 e=vec2(int(p<<16)>>16,int(p&0xfffe0000u)>>16)/32767.; vec3 v=vec3(e,1.-abs(e.x)-abs(e.y)); float t=max(-v.z,0.); v.x+=v.x>=0.?-t:t; v.y+=v.y>=0.?-t:t; return normalize(v); }
float unSign(uint p){ return (p&0x10000u)!=0u?-1.:1.; }
`;
// what a surface is made of, from the material table (16 texels each) and the two picture stacks
const MATERIALS = `//parts
uniform sampler2D uMat; uniform sampler2DArray uTexC,uTexD; uniform vec2 uTexN;
struct Mat{ vec4 base; vec3 emit,ns,specC,atten; float metal,rough,occ,trans,ior,coat,coatR,spec,dens,cut; int mode; bool unlit,thin; };
vec4 mt(int id,int k){ int i=id*16+k; return texelFetch(uMat,ivec2(i&1023,i>>10),0); }
vec2 uvFix(vec4 t,vec2 uv,float n){ int w=int(t.y); if(w>15){ int k=int(t.w); vec2 d=vec2((k&4095)+1,(k>>12)+1); return clamp(uv*d,vec2(.5),d-.5)/n; } float h=.5/n; int s=w&3,v=(w>>2)&3; if(s==1)uv.x=clamp(uv.x,h,1.-h); else if(s==2)uv.x=1.-abs(1.-mod(uv.x,2.)); if(v==1)uv.y=clamp(uv.y,h,1.-h); else if(v==2)uv.y=1.-abs(1.-mod(uv.y,2.)); return uv; }
#ifdef GRADS
#define TEX(S,T,UV,N) textureGrad(S,vec3(uvFix(T,UV,N),T.x),T.y>15.?vec2(0.):gx,T.y>15.?vec2(0.):gy)
#else
#define TEX(S,T,UV,N) textureLod(S,vec3(uvFix(T,UV,N),T.x),0.)
#endif
vec2 turned(vec2 uv,vec4 a,vec2 r){ uv*=a.xy; return vec2(r.x*uv.x+r.y*uv.y,-r.y*uv.x+r.x*uv.y)+a.zw; }
vec2 uvMove(int id,int ob,vec2 uv){ vec4 a=mt(id,12); vec2 r=mt(id,13).xy; if(r.x<1.5)return turned(uv,a,r); vec4 q=mt(id,14); int i=int(q.y)+ob*2; return turned(turned(uv,a,q.zw),mt(0,i),mt(0,i+1).xy); } // some nodes in this material have a move of their own
vec2 cell(vec2 uv,vec2 g,float k,float n){ vec2 h=min(.5*g/n,vec2(.5)); return (clamp(fract(uv),h,1.-h)+vec2(mod(k,g.x),floor(k/g.x)))/g; } // one frame of a sheet of them
vec2 uvAt(int id,int ob,vec2 uv,float n){ uv=uvMove(id,ob,uv); float c=mt(id,7).z; return c>0.?cell(uv,vec2(c,mt(id,8).z),floor(mt(id,9).z),n):uv; }
Mat getMat(int id,vec2 uv0,vec2 uv1,vec4 col,vec3 N,vec3 T,float ts,int ob){
 Mat m; vec4 a=mt(id,0),b=mt(id,1),c=mt(id,2),d=mt(id,3),e=mt(id,4),f=mt(id,5),g=mt(id,6),t0=mt(id,7),t1=mt(id,8),t2=mt(id,9),t3=mt(id,10),t4=mt(id,11); vec2 uv=uvMove(id,ob,uv0),uf=uv;
#ifdef GRADS
 vec2 gx=dFdx(uv),gy=dFdy(uv),hx=dFdx(uv1),hy=dFdy(uv1);
#endif
 float fb=0.; if(PICS&&t0.z>0.){ vec2 s=vec2(t0.z,t1.z); float k=floor(t2.z); fb=t2.z-k; uf=cell(uv,s,mod(k+1.,t3.z),uTexN.x); uv=cell(uv,s,k,uTexN.x);
#ifdef GRADS
 gx/=s; gy/=s;
#endif
 }
 m.base=a*col; m.emit=b.rgb; m.metal=b.a; m.rough=c.x; m.occ=1.; m.cut=c.w; m.mode=int(d.x); m.trans=d.z; m.ior=d.w; m.coat=e.x; m.coatR=max(e.y,.02); m.spec=e.z; m.unlit=e.w>.5; m.atten=f.rgb; m.dens=f.a; m.specC=g.rgb; m.thin=g.a>.5; m.ns=N;
 if(PICS&&t0.x>=0.){ // A negative column count marks a second layout for the base colour only.
#ifdef GRADS
 vec2 oldX=gx,oldY=gy; if(t0.z<0.){ gx=hx; gy=hy; }
#endif
 vec4 q=TEX(uTexC,t0,(t0.z<0.?uvMove(id,ob,uv1):uv),uTexN.x);
#ifdef GRADS
 gx=oldX; gy=oldY;
#endif
 if(fb>0.)q=mix(q,TEX(uTexC,t0,uf,uTexN.x),fb); m.base*=q; }
 if(PICS&&t1.x>=0.){ vec4 r=TEX(uTexD,t1,uv,uTexN.y); m.rough*=r.g; m.metal*=r.b; }
 if(PICS&&t3.x>=0.){ vec3 q=TEX(uTexC,t3,uv,uTexN.x).rgb; if(fb>0.)q=mix(q,TEX(uTexC,t3,uf,uTexN.x).rgb,fb); m.emit*=q; }
 float ow=mt(id,13).w; if(BUMP&&t2.x>=0.&&(ow>0.||dot(T,T)>.1)){ vec3 n=TEX(uTexD,t2,uv,uTexN.y).xyz*2.-1.; if(ow>0.){ int i=int(ow)-1+ob*3; m.ns=normalize(mt(0,i).xyz*n.x+mt(0,i+1).xyz*n.y+mt(0,i+2).xyz*n.z); if(dot(m.ns,N)<0.)m.ns=-m.ns; } else { n.xy*=c.y; vec3 t=normalize(T-N*dot(T,N)+1e-6); m.ns=normalize(t*n.x+cross(N,t)*ts*n.y+N*max(n.z,.05)); } }
#ifdef GRADS
 if(t4.x>=0.){ gx=t4.z>.5?hx:gx; gy=t4.z>.5?hy:gy; m.occ=mix(1.,TEX(uTexD,t4,(t4.z>.5?uv1:uv),uTexN.y).r,c.z); }
#endif
 if(PICS&&m.unlit){ vec4 l=mt(id,15); if(l.x>.5){ // light that was worked out beforehand, on the second layout
#ifdef GRADS
 gx=hx; gy=hy;
#endif
 m.base.rgb*=TEX(uTexC,vec4(l.x-1.,l.z,0.,0.),uv1,uTexN.x).rgb*l.y; } }
 m.rough=clamp(m.rough,.03,1.); m.metal=clamp(m.metal,0.,1.); if(m.mode==0)m.base.a=1.; return m; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
`;
// the world around the model: one long picture, centre facing -Z, turned by uEnvT (cos, sin)
const WORLD = `
uniform sampler2D uEnv; uniform vec3 uEnvK; uniform vec2 uEnvT;
vec3 envTurn(vec3 d){ return vec3(uEnvT.x*d.x-uEnvT.y*d.z,d.y,uEnvT.y*d.x+uEnvT.x*d.z); }
vec3 envBack(vec3 d){ return vec3(uEnvT.x*d.x+uEnvT.y*d.z,d.y,-uEnvT.y*d.x+uEnvT.x*d.z); }
vec2 envUv(vec3 d){ return vec2(atan(d.x,-d.z)/(2.*PI)+.5,acos(clamp(d.y,-1.,1.))/PI); }
float tail(float d,float r){ d/=abs(r); d*=d; return max(1.-d*d,0.); } // how much of a lamp is left near the end of its range, as in glTF
`;
// the world as the backdrop, which may be brighter, dimmer or softer than the light it gives. uSky: colour, and how far each dot is spread, in radians
const BEHIND = `
vec3 behind(vec3 d){ if(uSky.w<=0.)return textureLod(uEnv,envUv(d),0.).rgb*uSky.rgb; float l=max(0.,log2(uSky.w*.63*float(textureSize(uEnv,0).y)/PI)); vec3 x=normalize(vec3(-d.z,0.,d.x)+vec3(1e-6,0.,0.)),y=cross(x,d),s=vec3(0.);
 for(int i=0;i<32;i++){ float r=uSky.w*sqrt(-2.*log(1.-(float(i)+.5)/32.)),a=float(i)*2.39996; s+=textureLod(uEnv,envUv(normalize(d+(x*cos(a)+y*sin(a))*r)),l).rgb; } return s/32.*uSky.rgb; }
`;
const GGX = `
float ggxD(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float ggxL(float nx,float a){ return sqrt(a*a+(1.-a*a)*nx*nx); }
float ggxV(float nv,float nl,float a){ return .5/max(1e-7,nl*ggxL(nv,a)+nv*ggxL(nl,a)); }
vec2 envBrdf(float nv,float r){ vec4 q=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; } // the well-known Karis fit
vec3 fres(vec3 f0,float c){ float k=1.-c,k2=k*k; return f0+(1.-f0)*k2*k2*k; }
`;
const FULLFRAG = b => HEAD + `in vec2 vUv; out vec4 o;\n` + b;

// ---- drawing with triangles
const DRAW_VS = HEAD + UNPACK + `
layout(location=0) in vec3 aPos; layout(location=1) in uint aNrm; layout(location=2) in vec2 aUv; layout(location=3) in uint aTan; layout(location=4) in vec4 aCol; layout(location=5) in vec2 aUv1; layout(location=6) in uint aMat; layout(location=7) in uint aObj;
uniform mat4 uVP; out vec3 vP,vN,vT; out vec4 vUv,vCol; out float vS; flat out int vM,vO;
void main(){ vP=aPos; vN=unDir(aNrm); vT=aTan==0u?vec3(0.):unDir(aTan); vS=unSign(aTan); vUv=vec4(aUv,aUv1); vCol=aCol; vM=int(aMat); vO=int(aObj); gl_Position=uVP*vec4(aPos,1.); }`;
const INS = `in vec3 vP,vN,vT; in vec4 vUv,vCol; in float vS; flat in int vM,vO; uniform vec4 uEye; uniform vec3 uFwd; uniform vec4 uFloor; uniform vec3 uCentre; uniform float uSeed;
float noise1(vec2 p){ return fract(52.9829189*fract(dot(p+5.588238*uSeed,vec2(.06711056,.00583715)))); }
float floorFade(vec3 p){ return 1.-smoothstep(.3,1.,length(p.xz-uCentre.xz)/uFloor.y); }
vec3 facing(out vec3 V,out vec3 Ng){ V=uEye.w>.5?normalize(uEye.xyz-vP):-uFwd; Ng=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(Ng,V)<0.)Ng=-Ng; vec3 N=normalize(vN); return dot(N,Ng)<0.?-N:N; }
`;
const SHADE_FS = HEAD + `#define GRADS\n` + MATERIALS + WORLD + GGX + INS + `
out vec4 o;
uniform sampler2DArray uSpec; uniform sampler2D uLights,uBehind; uniform sampler2DArrayShadow uShadow; uniform mat4 uSM[4]; uniform vec4 uSlot[4]; uniform int uLightN,uSolid; uniform vec3 uSH[9]; uniform vec2 uRes; uniform mat4 uV; uniform vec4 uSolidC; uniform float uSpecN; uniform bool uStand;
vec3 shIrr(vec3 n){ return max(vec3(0.),uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*(n.x*n.y)+uSH[5]*(n.y*n.z)+uSH[6]*(3.*n.z*n.z-1.)+uSH[7]*(n.x*n.z)+uSH[8]*(n.x*n.x-n.y*n.y)); }
vec3 envSpec(vec3 d,float r){ vec2 u=envUv(envTurn(d)); float l=sqrt(r)*(uSpecN-1.),f=floor(l); return mix(textureLod(uSpec,vec3(u,f),0.).rgb,textureLod(uSpec,vec3(u,min(f+1.,uSpecN-1.)),0.).rgb,l-f)*uEnvK; }
float shadow(int s,vec3 p,vec3 n,float nl){ float b=uSlot[s].z; vec4 q=uSM[s]*vec4(p+n*b*(1.5+2.*(1.-nl)),1.); vec3 c=q.xyz/q.w*.5+.5; if(any(lessThan(c,vec3(0.)))||any(greaterThan(c,vec3(1.))))return 1.; float k=uSlot[s].w>0.?smoothstep(0.,.08,min(min(min(c.x,1.-c.x),min(c.y,1.-c.y)),1.-c.z)):1.; float a=noise1(gl_FragCoord.xy)*6.2832,sum=0.; for(int i=0;i<12;i++){ float r=sqrt((float(i)+.5)/12.),t=a+float(i)*2.39996; sum+=texture(uShadow,vec4(c.xy+vec2(cos(t),sin(t))*r*uSlot[s].y,float(s),c.z)); } return mix(1.,sum/12.,k); } // the fade goes before the loop: after it, a Raspberry Pi drew speckles in cel
vec4 lt(int i,int k){ return texelFetch(uLights,ivec2(k,i),0); }
uniform sampler2D uContact;
uniform vec4 uContactInfo;
uniform float uGroundGrain,uMeadow;
void pressSurface(inout Mat m){
 if(uContactInfo.w<=0.||vM!=int(uContactInfo.z))return;
 // Repeat whole cycles along the globe seam. Fade the blades before they alias.
 if(uMeadow>0.){
  vec2 blade=vUv.xy*vec2(2856.,1428.);
  float footprintGrass=length(fwidth(blade));
  float grassMask=smoothstep(.003,.047,m.base.g-max(m.base.b,m.base.r*.83))*smoothstep(.56,.88,abs(m.ns.y));
  if(grassMask>.01){
   vec2 field=vUv.xy*vec2(377.,188.);
   float broad=sin(field.x*6.283185+2.2*sin(field.y*6.283185))*.125;
   broad+=.085*cos(field.y*6.283185+3.*cos(field.x*6.283185));
   float tips=cos(6.283185*(blade.x+.29*sin(blade.y*3.14159)+.23*sin(field.x*6.283185)));
   float fine=(1.-smoothstep(.28,1.2,footprintGrass))*tips*.35;
   m.base.rgb*=1.+uMeadow*grassMask*(vec3(-.072,.039,-.115)+broad+fine);
  }
 }
 // Both frequencies wrap an integer number of times at the meridian.
 // The repeated half tile leaves a bilinear border on every side.
 if(uGroundGrain>0.){
  vec2 q=vUv.xy*vec2(96.,48.);
  vec2 span=fwidth(q)*128.;
  float footprint=max(span.x,span.y);
  float farBand=1.-smoothstep(.7,3.2,footprint*.25);
  if(farBand>0.){
   float rock=smoothstep(.06,.29,1.-abs(m.ns.y));
   vec2 coarse=textureLod(uContact,.25+.5*fract(q*.25),0.).ba;
   float g=(mix(coarse.x,coarse.y,rock)-.502)*farBand*.96;
   float fineBand=1.-smoothstep(.75,3.,footprint);
   if(fineBand>0.){
    vec2 fine=textureLod(uContact,.25+.5*fract(q),0.).ba;
    g+=(mix(fine.x,fine.y,rock)-.502)*fineBand*1.26;
   }
   m.base.rgb*=clamp(1.+g*uGroundGrain,.33,1.7);
   m.rough=clamp(m.rough+g*uGroundGrain*.18,.1,1.);
  }
 }
 vec2 uv=.5+(vP.xz-uContactInfo.xy)*uContactInfo.w;
 if(any(greaterThan(abs(uv-.5),vec2(.499))))return;
 vec2 field=textureLod(uContact,uv,0.).rg;
 if(field.x<.002)return;
 vec2 d=1./vec2(textureSize(uContact,0));
 vec2 slope=vec2(textureLod(uContact,uv+vec2(d.x,0),0.).r-textureLod(uContact,uv-vec2(d.x,0),0.).r,
                 textureLod(uContact,uv+vec2(0,d.y),0.).r-textureLod(uContact,uv-vec2(0,d.y),0.).r);
 float a=field.x, rim=smoothstep(.01,.19,a)*(1.-smoothstep(.19,.46,a)), core=smoothstep(.18,.9,a);
 m.ns=normalize(m.ns+vec3(slope.x,0.,slope.y)*mix(-.55,1.4,smoothstep(.06,.35,a)));
 m.base.rgb=mix(m.base.rgb,m.base.rgb*mix(vec3(.34,.23,.16),vec3(.33,.49,.69),field.y),core);
 m.base.rgb+=rim*mix(vec3(.067,.046,.019),vec3(.25,.30,.36),field.y);
 m.rough=mix(m.rough,.32,core*(1.-field.y));
}
void main(){
 vec3 V,Ng,N=facing(V,Ng); Mat m=getMat(vM,vUv.xy,vUv.zw,vCol,N,vT,vS,vO); pressSurface(m); float fade=1.; if(m.mode==4)discard; if(m.mode==3)fade=floorFade(vP); bool only=m.mode==3&&uFloor.z>1.5; vec2 sun=vec2(0.); if(m.mode==1&&m.base.a<m.cut)discard;
 if(uSolid>0){ vec3 n=normalize(mat3(uV)*N),c=uSolidC.a>1.5?.35+.5*fract(vec3(.618,.755,.569)*float(vO*7+3)):uSolidC.a>.5?mt(vM,0).rgb*vCol.rgb*(mt(vM,7).x>=0.?textureLod(uTexC,vec3(uvFix(mt(vM,7),uvAt(vM,vO,mt(vM,7).z<0.?vUv.zw:vUv.xy,uTexN.x),uTexN.x),mt(vM,7).x),mt(vM,7).y>15.?0.:log2(uTexN.x)-5.).rgb:vec3(1.)):uSolidC.rgb; c=min(c,vec3(.9)); // three fixed lamps that follow the camera
  float k=max(dot(n,normalize(vec3(-.45,.75,.6))),0.),f=max(dot(n,normalize(vec3(.8,.1,.35))),0.),r=max(dot(n,normalize(vec3(.1,-.5,-.75))),0.); vec3 h=normalize(normalize(vec3(-.45,.75,.6))+vec3(0,0,1)); float s=pow(max(dot(n,h),0.),uSolid==3?60.:26.);
  vec3 L=vec3(1.,.97,.93)*k*.78+vec3(.80,.89,1.)*f*.30+vec3(.55,.6,.7)*r*.3+.17+.08*n.y; if(uSolid==2)L=mix(vec3(.30,.20,.17),vec3(1.05,.95,.88),smoothstep(-.4,1.,dot(n,normalize(vec3(-.4,.7,.6))))); if(uSolid==3)c=mix(c,vec3(.8),.5)*.6;
  o=vec4(c*L+s*(uSolid==3?.9:uSolid==2?.03:.16),1.)*fade; return; }
 if(m.unlit){ float k=mt(vM,15).w,sh=1.; if(k>0.)for(int s=0;s<4;s++){ int i=int(uSlot[s].x); if(i<0)continue; vec3 L=lt(i,0).x<.5?lt(i,1).xyz:normalize(lt(i,1).xyz-vP); float nl=dot(Ng,L); if(nl>0.)sh=min(sh,mix(1.,shadow(s,vP,Ng,nl),smoothstep(0.,.25,nl))); } // baked surfaces are darkened by what stands on them
  o=vec4(m.base.rgb*(1.-k*(1.-sh)),1.)*(m.mode==2?m.base.a:1.); return; }
 vec3 f0d=min(pow((m.ior-1.)/(m.ior+1.),2.)*m.specC*m.spec,vec3(1.)),f0=mix(f0d,m.base.rgb,m.metal),dif=m.base.rgb*(1.-m.metal)*(1.-m.trans); vec3 dn=max(abs(dFdx(N)),abs(dFdy(N))); float rough=clamp(m.rough+.25*max(dn.x,max(dn.y,dn.z)),.045,1.),al=rough*rough; // tight creases sparkle less
 N=m.ns; float nv=clamp(abs(dot(N,V)),1e-3,1.); vec2 ab=envBrdf(nv,rough); vec3 Fe=f0*ab.x+ab.y*clamp(50.*f0.g,0.,1.),ms=1.+f0*(1./(ab.x+ab.y)-1.); vec3 R=reflect(-V,N),kd=dif*(1.-Fe);
 float horizon=clamp(1.+dot(R,Ng),0.,1.); vec3 df=kd*shIrr(envTurn(N))*uEnvK*m.occ,sp=Fe*ms*envSpec(R,rough)*horizon*mix(1.,m.occ,.7); float cf=0.; vec3 cs=vec3(0.); if(m.coat>0.){ cf=m.coat*(.04+.96*pow(1.-nv,5.)); cs=envSpec(R,m.coatR)*cf; }
 float soft=mt(vM,13).z>0.?.4:0.; df*=1.+soft; // light creeps round things it can soak into
 for(int i=0;i<uLightN;i++){ vec4 a=lt(i,0),b=lt(i,1),c=lt(i,2),u=lt(i,3),v=lt(i,4); int ty=int(a.x); vec3 L,E; float w=0.; if(ty==0){ L=b.xyz; E=c.rgb; w=a.w<1.?acos(a.w):0.; } else { vec3 q=b.xyz-vP; float d2=max(dot(q,q),1e-8),d=sqrt(d2); L=q/d; float cl=dot(L,cross(u.xyz,v.xyz)); if(ty==3){ float A=a.z*a.w*(b.w>.5?PI:4.); E=c.rgb*A*max(cl,0.)/max(d2,A*.3); w=sqrt(A/PI)/d; } else { E=c.rgb/max(d2,a.z*a.z); w=a.z/d; if(ty==2)E*=smoothstep(c.a,max(u.a,c.a+1e-4),cl); } E*=tail(d,v.a); }
  float nl=dot(N,L),nd=(nl+soft)/(1.+soft); if(nd<=0.||lum(E)<=0.)continue; nl=max(nl,1e-4); float sh=1.; for(int s=0;s<4;s++)if(int(uSlot[s].x)==i)sh=shadow(s,vP,Ng,clamp(dot(Ng,L),0.,1.)); if(only)sun+=lum(E)*nd/PI*vec2(sh,1.); if(uStand)sp*=mix(.3,1.,sh); if(sh<=0.&&soft<=0.)continue; // the lamp stands in for a bright window, so its shadow hides the reflection too
  vec3 H=normalize(L+V); float nh=clamp(dot(N,H),0.,1.),vh=clamp(dot(V,H),0.,1.),a2=clamp(al+w*.35,0.,1.); vec3 F=fres(f0,vh);
  df+=kd/PI*E*nd*mix(sh,1.,soft*.5); sp+=F*ms*min(ggxD(nh,a2)*al*al/(a2*a2),200.)*ggxV(nv,nl,al)*E*nl*sh; if(m.coat>0.){ float k0=m.coatR*m.coatR,ca=clamp(k0+w*.35,0.,1.); cs+=m.coat*(.04+.96*pow(1.-vh,5.))*min(ggxD(nh,ca)*k0*k0/(ca*ca),200.)*ggxV(nv,nl,k0)*E*nl*sh; } }
 float al1=m.mode==2?m.base.a:1.; vec3 c=df*al1+sp+m.emit*al1; if(m.trans>0.){ float g=m.trans*(1.-m.metal); vec3 rd=m.thin?-V:refract(-V,N,1./m.ior); vec2 uv=gl_FragCoord.xy/uRes+(m.thin?vec2(0.):(mat3(uV)*(rd+V)).xy*vec2(uRes.y/uRes.x,1.)*.32); vec4 bh=textureLod(uBehind,clamp(uv,.001,.999),log2(uRes.y*.12)*m.rough); vec3 tint=m.base.rgb*(m.dens>0.?pow(max(m.atten,vec3(1e-3)),vec3(min(4.,uFloor.w*.3*m.dens))):vec3(1.)); c+=(bh.rgb+(1.-bh.a)*envSpec(rd,m.rough))*tint*g*(1.-fres(f0d,nv)); }
 if(only){ sun+=lum(max(shIrr(envTurn(N))*uEnvK,vec3(0.))); o=vec4(0.,0.,0.,(1.-sun.x/max(sun.y,1e-6))*fade); return; }
 c=c*(1.-cf)+cs; o=vec4(c,clamp(al1+(m.mode==2?lum(Fe):0.)*(1.-al1),0.,1.))*fade; }`;
const CUT = `vec2 uv=uvMove(vM,vO,mt(vM,7).z<0.?vUv.zw:vUv.xy); vec2 gx=dFdx(uv),gy=dFdy(uv); vec4 t=mt(vM,7); if(t.z>0.){ vec2 s=vec2(t.z,mt(vM,8).z); gx/=s; gy/=s; uv=cell(uv,s,floor(mt(vM,9).z),uTexN.x); } float a=mt(vM,0).a*vCol.a; if(t.x>=0.)a*=TEX(uTexC,t,uv,uTexN.x).a;`;
// facing and distance, for soft corners, outlines and the grid
const GEO_FS = HEAD + `#define GRADS\n` + MATERIALS + INS + `out vec4 o; uniform mat4 uV; void main(){ vec3 V,Ng,N=facing(V,Ng); int mode=int(mt(vM,3).x); if(mode==4||mode==3&&floorFade(vP)<.5)discard; // A faded matte has no glass reflection to keep in the focus and lighting depth pass.
 bool matte=mode==2 && mt(vM,2).x>=.999 && mt(vM,1).a==0. && mt(vM,3).w==1.;
 if(mode==1||matte){ ${CUT} if(a<(matte?.5:mt(vM,2).w))discard; } o=vec4(mat3(uV)*N,-(uV*vec4(vP,1.)).z*(mode==3?-1.:1.)); }`;
const SHADOW_FS = HEAD + `#define GRADS\n` + MATERIALS + INS + `void main(){ vec4 d=mt(vM,3); if(d.x>2.5||mt(vM,4).w>.5&&mt(vM,15).w>0.)discard; if(d.x>.5||d.z>0.){ ${CUT} if(d.x==1.?a<mt(vM,2).w:(d.x<.5?1.:a)*(1.-.75*d.z)<noise1(gl_FragCoord.xy))discard; } }`;
const LINE_FS = HEAD + `out vec4 o; uniform vec4 uCol; void main(){ o=uCol; }`;

const VIEW = `
uniform float uExp; uniform int uView;
vec3 toS(vec3 c){ c=clamp(c,0.,1.); return mix(12.92*c,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c)); }
vec3 look(vec3 c){ if(uView==4)return c; c=max(c,vec3(0.))*uExp; if(uView==3)return clamp(c,0.,1.);
 if(uView==0){ float p=max(c.r,max(c.g,c.b)); if(p>.76){ float n=1.-.0576/(p-.52); c*=n/p; c=mix(c,vec3(n),1.-1./(.15*(p-n)+1.)); } } // bright colours keep their hue, after the Khronos PBR Neutral curve (Apache 2.0)
 if(uView==5){ c=mat3(.88,.055,.05, .085,.89,.10, .035,.055,.85)*max(c,1e-6); vec3 y=1./(1.+exp(-.7316*log2(c/.18)+.02)); y=mix(y,y*y*(3.-2.*y),.42); return clamp(mat3(1.13,-.055,-.05, -.095,1.115,-.10, -.035,-.06,1.15)*y,0.,1.); } // our own film curve, from the doughnut picture
 if(uView==6){ c=mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777)*(c/.6); c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return toS(clamp(mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602)*c,0.,1.)); } // Stephen Hill's fit of the ACES film curve
 if(uView==1){ c*=.72; c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.); } // Narkowicz's public-domain filmic fit
 return toS(c); }
`;
// joins the triangle picture to its corners, outlines, grid and backdrop
const JOIN_FS = FULLFRAG(WORLD + 'uniform vec4 uSky;' + BEHIND + VIEW + GRID + `
// Integrate the light reaching dust along the camera ray. The directional
// projection is affine, so each step costs one filtered shadow lookup.
// Decay and warm scatter follow Quest. Never snap to a screen grid or use
// the palette dither to decide whether the light can get through a gap.
uniform sampler2DArrayShadow uShaftMap;
uniform mat4 uShaftMatrix;
// Beer attenuation at the first visible surface. Use the depth already
// read for the ink pass. Two wind directions lift the cool bank above
// the water. Correct for the dip of the sphere under a moving tangent.
uniform vec4 uMistAir,uMistBank;
float mistOnRay(vec3 eye,vec3 ray,float depth){
 if(depth<=19.)return 0.;
 float span=depth-19.;
 vec3 p=eye+ray*depth;
 float height=p.y+dot(ray.xz,ray.xz)*depth*depth*uMistBank.y;
 float wave=sin(dot(p.xz,vec2(.066,.031))+uMistBank.w*6.);
 wave+=.42*sin(dot(p.xz,vec2(-.043,.136))-uMistBank.w*11.);
 float top=uMistBank.x*(1.+.33*wave+.44*uMistBank.z);
 float low=1.-smoothstep(.09*top,1.45*top,height);
 float wisps=1.-smoothstep(.06,.33,abs(height/top-.78));
 float thickness=.74+low*(1.52+.35*wave)+.58*wisps;
 float cloud=1.-exp(-span*uMistAir.w*thickness*(1.+.76*uMistBank.z));
 return cloud*.81*smoothstep(0.,17.,span);
}
uniform vec4 uShaftSun,uShaftTint;
vec3 sunScatter(vec3 origin,vec3 ray,float limit){
 float reach=uShaftSun.w;
 float travel=min(reach,limit);
 vec3 p=(uShaftMatrix*vec4(origin,1.)).xyz*.5+.5;
 vec3 stepUV=(uShaftMatrix*vec4(ray*travel,0.)).xyz*(.5/32.);
 float scatter=0.,fall=1.,decay=exp(-1.7*travel/(reach*32.));
 p+=stepUV*.5;
 for(int i=0;i<32;i++){
  vec3 edge=min(p,1.-p);
  float inside=smoothstep(.0,.045,min(edge.x,min(edge.y,edge.z)));
  scatter+=inside*fall*texture(uShaftMap,vec4(p.xy,uShaftTint.w,p.z));
  p+=stepUV; fall*=decay;
 }
 float mu=max(dot(ray,uShaftSun.xyz),0.);
 return uShaftTint.rgb*(scatter*travel/(32.*reach))*(.55+1.65*mu*mu*mu);
}
uniform sampler2D uC,uG; uniform vec2 uRes; uniform vec4 uLens; uniform float uFlat,uRad,uSeed; uniform mat4 uCam; uniform vec4 uBack,uFx,uCrush;
vec3 at(vec2 uv,float d){ vec2 q=uLens.zw+(uv*2.-1.)*uLens.xy; return uFlat>.5?vec3(q,-d):vec3(q*d,-d); }
// Three vec4s per beam: opening and radius, unit direction and length, tint.
uniform vec4 uBeams[24];
uniform vec4 uPrism;
uniform int uBeamCount;
vec3 shaftGlow(vec3 eye,vec3 ray,float depth){
 vec3 sum=vec3(0.);
 for(int i=0;i<uBeamCount;i++){
  vec4 start=uBeams[3*i],axis=uBeams[3*i+1];
  vec3 delta=start.xyz-eye;
  float k=dot(ray,axis.xyz),crossing=max(.001,1.-k*k);
  float t=(dot(ray,delta)-k*dot(axis.xyz,delta))/crossing;
  // Viewed end-on, sample inside the beam rather than behind the eye.
  t=mix(dot(ray,delta+axis.xyz*axis.w*.25),t,smoothstep(.001,.005,crossing));
  vec3 closest=t*ray-delta;
  float along=dot(closest,axis.xyz),fraction=along/axis.w;
  float radius=start.w*(1.+1.512*max(fraction,0.));
  vec3 offset=(closest-axis.xyz*along)/radius;
  float d=dot(offset,offset),span=min(axis.w*.5,radius*inversesqrt(crossing));
  float cover=smoothstep(-span,span,depth-t)*smoothstep(0.,span,t);
  float ends=smoothstep(-.024,.051,fraction)*(1.-smoothstep(.444,1.,fraction));
  sum+=uBeams[3*i+2].rgb*cover*ends*(exp2(-2.8*d)+.13*exp2(-.27*d));
 }
 return sum;
}
uniform float uFlameSize;
uniform vec2 uFireStyle;
uniform vec4 uFlame;
float coalHash(vec3 p){
 p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float flameNoise(vec3 p){
 vec3 i=floor(p),a=fract(p);a=a*a*(3.-2.*a);
 vec2 o=vec2(0.,1.);
 return mix(mix(mix(coalHash(i),coalHash(i+o.yxx),a.x),mix(coalHash(i+o.xyx),coalHash(i+o.yyx),a.x),a.y),
 mix(mix(coalHash(i+o.xxy),coalHash(i+o.yxy),a.x),mix(coalHash(i+o.xyy),coalHash(i+o.yyy),a.x),a.y),a.z);
}
// Read the actual visible surface in hearth space, so coals cannot shine
// through a stone or a foreground character. Each spoke has two tapered logs.
vec3 logHeat(vec3 p){
 if(p.y<-.13||p.y>.47||dot(p.xz,p.xz)>.41)return vec3(0.);
 float sector=floor(atan(p.z,p.x)*.95492966+.5);
 float angle=sector*1.04719755;
 vec2 axis=vec2(cos(angle),sin(angle));
 float side=dot(p.xz,vec2(-axis.y,axis.x));
 vec2 along=vec2(dot(p.xz,axis),p.y);
 vec3 colour=vec3(0.);
 for(int j=0;j<2;j++){
  vec2 start=j==0?vec2(.524,-.027):vec2(.54,0.);
  vec2 slope=j==0?vec2(-.616,.393):vec2(-.413,.378);
  float t=dot(along-start,slope)/dot(slope,slope);
  if(t<0.||t>1.)continue;
  float across=dot(along-start,normalize(slope.yx*vec2(1.,-1.)));
  float radius=j==0?mix(.126,.084,t):mix(.084,.053,t);
  float skin=length(vec2(side,across))/radius;
  if(skin<.855||skin>1.04)continue;
  float seed=sector*17.+float(j)*7.;
  float grain=atan(side,across)*1.75+seed;
  float tooth=flameNoise(vec3(grain*2.,t*26.,seed));
  float seam=abs(fract(grain+.075*sin(24.*t+seed)+.19*tooth)-.5);
  float split=1.-smoothstep(.032,.139,seam);
  float feed=fract(uFlame.w*.41+seed*.317+floor(grain)*.137);
  float front=1.-smoothstep(.014,.106,abs(t-(feed*1.25-.13)));
  float pulse=.52+.27*sin(3.1*uFlame.w+seed-12.*t)+.21*tooth;
  float ember=front*smoothstep(.21,.45,tooth);
  float burn=split*(.28+pulse)+.21*max(0.,pulse-.6);
  colour+=smoothstep(.01,.19,t)*(vec3(3.4,.185,.008)*burn+vec3(9.,3.1,.24)*ember*split);
 }
 return colour;
}
vec3 hearthLight(vec3 origin,vec3 direction,float limit){
 vec3 eye=(origin-uFlame.xyz)/uFlameSize,centre=eye-vec3(0.,.78,0.);
 float b=dot(direction,centre),disc=b*b-dot(centre,centre)+1.05;
 if(disc<=0.||b>=0.)return vec3(0.);
 float lo=max(0.,-b-sqrt(disc)),hi=min(limit/uFlameSize,-b+sqrt(disc));
 if(hi<=lo)return vec3(0.);
 if(uFireStyle.x>.5){
  // Clip the ray to the column of hot air before sampling the flame.
  float a=dot(direction.xz,direction.xz);
  if(a>.00001){
   float axis=dot(direction.xz,eye.xz);
   float hit=axis*axis-a*(dot(eye.xz,eye.xz)-.4356);
   if(hit<=0.)return vec3(0.);
   float reach=sqrt(hit);
   lo=max(lo,(-axis-reach)/a);hi=min(hi,(-axis+reach)/a);
  }
  if(hi<=lo)return vec3(0.);
 }
 float stepSize=(hi-lo)/24.,clock=uFlame.w;
 vec3 energy=vec3(0.);
 for(int i=0;i<24;i++){
  vec3 p=eye+direction*(lo+(float(i)+.5)*stepSize);
  float h=p.y;
  if(uFireStyle.x>.5){
   if(h<.02||h>1.72)continue;
   // Advect the folds up the column. The hotter middle rises faster.
   float wake=h*4.8-4.5*clock;
   vec3 q=vec3(p.x*4.6,h*2.9-clock*3.75,p.z*4.6);
   vec2 curl=vec2(flameNoise(q),flameNoise(q+11.1))-.5;
   p.xz+=curl*(.092+.235*h);
   p.x+=h*(.058*sin(wake)+.032*sin(wake*1.88));
   float wave=flameNoise(q*2.34+vec3(curl.x,.22*clock,curl.y)*1.7)-.5;
   // The two outer tongues peel off from the logs and curl back in.
   float fork=.348-.071*h-.088*h*h+.061*sin(wake*1.65);
   vec2 left=p.xz+vec2(fork,.083);
   vec2 right=p.xz-vec2(fork,.105);
   float centreHeat=.224-.133*h+.028*sin(wake*.83)-length(p.xz);
   float leftHeat=.153-.115*h+.048*sin(wake+.6)-length(left);
   float rightHeat=.146-.124*h-.046*sin(wake)-length(right);
   float heat=max(centreHeat,max(leftHeat,rightHeat))+wave*(.12+.078*h)+.085*curl.y;
   float gas=smoothstep(-.024,.019,heat)*smoothstep(.02,.19,h)*(1.-smoothstep(1.31,1.71,h));
   float wall=1.-smoothstep(.006,.039,abs(heat-.023));
   float hot=smoothstep(.041,.129,heat+.039*wave+.023*curl.x);
   vec3 tint=mix(vec3(3.2,.086,.001),vec3(8.7,4.7,1.34),hot);
   energy+=gas*(tint+wall*vec3(2.9,.98,.026))*stepSize*1.54;
   continue;
  }
  if(h<0.||h>1.72||dot(p.xz,p.xz)>.44)continue;
  // Follow three separate draughts out of the log pile. The broad
  // curl rises more slowly than the fine ripples on the flame front.
  vec3 q=p*vec3(4.8,2.35,4.8)-vec3(.26,3.1,.17)*clock;
  vec2 curl=vec2(flameNoise(q),flameNoise(q+11.1))-.5;
  p.xz+=curl*(.072+.26*h);
  p.x+=.073*h*sin(5.2*h-3.2*clock);
  float wave=flameNoise(q*2.21+vec3(curl.x,0.,curl.y)*1.6)-.5;
  float plume=.238-.142*h-length(p.xz);
  float fork=.29-.086*h;
  vec2 left=p.xz+vec2(fork+.06*sin(h*7.-clock*4.),.092);
  vec2 right=p.xz-vec2(fork+.05*cos(h*8.-clock*5.),.07);
  float tips=max(.166-.143*h-length(left),.175-.171*h-length(right));
  float heat=max(plume,tips)+wave*.16+.093*curl.y;
  float gas=smoothstep(-.033,.043,heat)*smoothstep(.045,.33,h)*(1.-smoothstep(1.26,1.69,h));
  float edge=1.-smoothstep(.018,.085,abs(heat-.044));
  float hot=smoothstep(.033,.16,heat+.034*wave);
  vec3 tint=mix(vec3(3.6,.24,.004),vec3(8.,5.1,1.55),hot);
  energy+=gas*(tint+edge*vec3(2.4,.73,.012))*stepSize*2.25;
 }
 return energy;
}
float hash(vec2 p){ return fract(52.9829189*fract(dot(p+5.588238*uSeed,vec2(.06711056,.00583715)))); }
float bayer(ivec2 p){ int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return float(m[(p.y&3)*4+(p.x&3)])/16.-.5; }
void main(){
 vec4 c=texture(uC,vUv),g=texture(uG,vUv); bool base=g.w<0.; g.w=abs(g.w); ivec2 px=ivec2(gl_FragCoord.xy); vec2 e=1./uRes; vec3 q=vec3(uLens.zw+(vUv*2.-1.)*uLens.xy,-1.); vec3 ro=uCam[3].xyz,rd=normalize(mat3(uCam)*q); if(uFlat>.5){ ro+=mat3(uCam)*vec3(q.xy,0.); rd=-uCam[2].xyz; }
 if(g.w>0.&&uFx.x>0.){ vec3 P=at(vUv,g.w),N=normalize(g.xyz); float R=uRad*uFx.y,occ=0.,a=hash(gl_FragCoord.xy)*6.2832,pr=min((uFlat>.5?R/uLens.y:R/(g.w*uLens.y))*.5,.2); for(int i=0;i<14;i++){ float r=(float(i)+.6)/14.,t=a+float(i)*2.39996; vec2 uv=vUv+vec2(cos(t)*uRes.y/uRes.x,sin(t))*r*pr; float d=abs(texture(uG,uv).w); if(d<=0.)continue; vec3 v=at(uv,d)-P; float l=length(v)+1e-6; occ+=max(0.,dot(v/l,N)-.08)*(1.-smoothstep(R*.4,R*1.2,l)); } float dim=1.-uFx.x*min(1.,occ/14.*2.2); if(base&&uGrid[7].w>0.)c.a=1.-(1.-c.a)*dim; c.rgb*=dim; }
 if(uFx.z>0.&&g.w>0.&&!base){ vec4 l=texture(uG,vUv-vec2(e.x,0)),r=texture(uG,vUv+vec2(e.x,0)),d=texture(uG,vUv-vec2(0,e.y)),u=texture(uG,vUv+vec2(0,e.y)); float k=(r.x-l.x)+(u.y-d.y),far=max(max(abs(l.w-g.w),abs(r.w-g.w)),max(abs(d.w-g.w),abs(u.w-g.w))); if(far<uRad*.02)c.rgb*=1.+clamp(k,-.5,.5)*uFx.z*(k<0.?.9:.5); }
 float ed=0.; if(uFx.w>0.){ float w=g.w>0.?g.w:1e4; for(int i=0;i<4;i++){ vec2 j=i==0?vec2(e.x,0):i==1?vec2(-e.x,0):i==2?vec2(0,e.y):vec2(0,-e.y); vec4 s=texture(uG,vUv+j); if(base&&s.w<=0.||s.w<0.&&g.w<=0.)continue; s.w=abs(s.w); float sw=s.w>0.?s.w:1e4; if(w-sw>uRad*.05+w*.012){ if(g.w<=0.||dot(at(vUv+j,sw)-at(vUv,w),normalize(g.xyz))>uRad*.02+w*.006)ed=1.; } else if(w<9e3&&abs(w-sw)<uRad*.05+w*.02&&dot(s.xyz,g.xyz)<.55&&s.w>=g.w)ed=max(ed,.55); } }
 if(uMistAir.w>0.&&g.w>0.){
  float veil=mistOnRay(ro,rd,g.w*(uFlat>.5?1.:length(q)));
  c.rgb=mix(c.rgb,c.a*uMistAir.rgb,veil);
  ed*=1.-.88*veil;
 }
 if(uShaftSun.w>0.){
  float depth=g.w>0.?g.w*(uFlat>.5?1.:length(q)):uShaftSun.w;
  c.rgb+=sunScatter(ro,rd,depth)*((uDrop[0].w>0.||uBack.a>.25)?1.:c.a);
 }
 if(uFlame.w>=0.||uBeamCount>0){
  float stopAt=g.w>0.?g.w*(uFlat>.5?1.:length(q)):1e8;
  vec3 glow=uFlame.w>=0.?hearthLight(ro,rd,stopAt):vec3(0.);
  if(uFireStyle.y>.5&&uFlame.w>=0.&&g.w>0.)glow+=logHeat((ro+rd*stopAt-uFlame.xyz)/uFlameSize);
  if(uBeamCount>0)glow+=shaftGlow(ro,rd,stopAt);
  c.rgb+=glow;
  if(uDrop[0].w<=0.&&uBack.a<=.25)c.a=max(c.a,1.-exp(-max(glow.r,max(glow.g,glow.b))));
 }
 float had=c.a; vec4 bg=vec4(0.); if(uDrop[0].w>0.); else if(uBack.a>.5)bg=vec4(uBack.rgb,1.); else if(uBack.a>.25)bg=vec4(behind(envTurn(rd)),1.);
 c=c+(1.-c.a)*bg; vec3 r=look(c.rgb/max(c.a,1e-4)); if(uDrop[0].w>0.){ r=mix(dropAt(vUv,rd,gl_FragCoord.xy),r,c.a); c.a=1.; } else if(uGrid[7].z>0.&&had<1.)r+=grain(gl_FragCoord.xy)/255.*(1.-had);
 if(uPrism.x>0.){
  vec3 d=rd;
  float t=uPrism.y,k=uPrism.x;
  float depth=g.w*length(q),edge=length(fwidth(r));
  if(g.w<=0.||(uPrism.z>0.&&depth>uPrism.z)){
   // Fold the direction on the unit sphere. Integer petals meet at the meridian.
   float phi=(dot(d.xz,d.xz)>1e-12?atan(d.x,-d.z):0.);
   float pole=1.-smoothstep(.7,.99,abs(d.y));
   float arch=.5+.5*cos(8.*phi+.46*t+3.*d.y);
   vec2 cell=vec2((arch-.5)*1.64*pole,(d.y-.23)*6.+.27*sin(t*.54+phi*4.)*pole);
   float radius=length(cell);
   float turn=(radius>1e-6?atan(cell.y,cell.x):0.)+1.93*radius-.49*t;
   float petal=cos(6.*turn+1.8*sin(3.*turn+.4*t))*exp(-.53*radius)*pole;
   float ripple=sin(11.*radius+petal*2.7-1.1*t);
   float warp=sin(7.*d.x+2.*d.z+t*.53)+.42*sin(14.*d.z-5.*d.y-t*.31);
   float wave=12.*d.y+1.37*warp+1.56*petal+1.12*ripple+sin(8.*d.y-t*.6);
   vec3 dye=.5+.5*cos(vec3(.2,2.2944,4.3888)+wave+t*.67);
   float silk=pow(.5+.5*cos(2.3*wave-.91*t),5.);
   float lace=pow(.5+.5*cos(25.*radius+4.*petal+1.3*ripple-.7*t),14.)*pole;
   vec3 mist=vec3(.35,.39,.49)+.24*dye.yzx;
   vec3 enamel=vec3(.105,.069,.198)+dye*(.41+.21*silk)+vec3(.14,.25,.23)*lace;
   vec3 heavens=mix(mist,enamel,smoothstep(-.12,.235,d.y));
   // Small flecks move with the sphere, never with screen pixels.
   vec3 dust=fract(d*86.+.17*sin(t*.29+d.yzx*7.))-.5;
   heavens+=vec3(.43,.32,.21)*smoothstep(.0,.07,.082-length(dust));
   float roll=t*.038-.28;
   float sector=floor(((dot(d.xz,d.xz)>1e-12?atan(d.x,-d.z):0.)-roll)*1.1140846+.5);
   float a=sector*.8975979+roll,j=mod(sector,7.);
   float el=.163+.066*mod(j,3.)+.026*sin(t*.64+j);
   vec3 axis=vec3(sin(a)*cos(el),sin(el),-cos(a)*cos(el));
   vec3 east=vec3(cos(a),0.,sin(a));
   float rad=.084+.025*cos(j*2.6);
   vec2 uv=vec2(dot(d,east),dot(d,cross(east,axis)))/rad;
   float rr=length(uv);
   if(dot(d,axis)>.95&&rr<2.4){
    float fade=smoothstep(.15,.94,k);
    float z=sqrt(max(0.,1.-rr*rr));
    float w=uv.y+.22*uv.x+.025*sin(11.*uv.x+t*.7);
    float rings=length(vec2(uv.x,w*3.95));
    float belt=smoothstep(1.18,1.22,rings)*(1.-smoothstep(1.62,1.68,rings));
    float day=max(0.,dot(vec3(uv,z),vec3(-.68,.61,.4)));
    vec3 tint=.48+.46*cos(vec3(.2,2.294,4.389)+j*2.6+.36*sin(w*21.+z*3.+t*.5));
    vec3 surface=vec3(.032,.014,.082)+tint*(.18+.69*day)+vec3(.17,.25,.42)*pow(1.-z,3.);
    heavens+=tint*.17*exp(-4.*abs(rr-1.))*fade;
    heavens=mix(heavens,surface,fade*(1.-smoothstep(.98,1.01,rr)));
    heavens=mix(heavens,vec3(.98,.67,.28),belt*fade*(.58+.27*cos(43.*rings))*max(step(1.,rr),step(w,0.)));
   }
   r=mix(r,heavens,k);
  }else{
   // Restrict relief to the landscape. Match distant air to the sky.
   float farAir=smoothstep(28.,152.,depth);
   vec3 vivid=max(vec3(0.),(r-.45)*1.24+.386);
   vivid+=clamp((r-.47)*edge*.49,vec3(-.09),vec3(.09));
   vivid=mix(vivid,vec3(.46,.49,.62),.38*farAir);
   r=mix(r,vivid,k);
  }
  // Apply the colour shift to the picture before editor and HUD overlays.
  float phase=t*.47-.65*sin(t*.47);
  float angle=radians(k*(uPrism.w>0.?38.:128.*sin(phase)+42.*sin(2.2*phase)));
  float cs=cos(angle),sn=sin(angle);
  float luma=dot(r,vec3(.213,.715,.072));
  vec3 rotated=mix(vec3(luma),r,cs)+sn*vec3(r.b-luma,dot(r,vec3(.143,.140,-.283)),luma-r.r);
  r=clamp((mix(vec3(luma),rotated,1.+k*(uPrism.w>0.?.13:.22))-.5)*(1.+k*.115)+.5,0.,1.);
 }
 if(uGrid[0].w>0.){ float z; vec4 l=gridAt(vUv,uLens,uRes,uFlat,uCam,z); if(uView==4)l.rgb=pow(l.rgb,vec3(2.2)); if(!(g.w>0.&&z>0.&&z<=g.w*(base?1.02:1.)))l.a*=1.-had; float k=l.a+c.a*(1.-l.a); r=mix(r*c.a,l.rgb,l.a)/max(k,1e-5); c.a=k; }
 r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w); c.a=max(c.a,ed*uFx.w);
 if(uCrush.x>1.){ r=pow(r,vec3(.94))*vec3(1.03,1.,.96); r=(r-.5)*1.06+.5; r=floor(clamp(r+bayer(px)*uCrush.y/uCrush.x,0.,1.)*uCrush.x+.5)/uCrush.x; c.a=c.a>.5?1.:0.; }
 o=vec4(r*c.a,c.a); }`);
// Lines, dots and triangles laid over the scene. Kind 0: triangles, 1: a line as a strip facing the camera, 2: a dot, a ring or a square, 3: a line with round ends. Anything that goes behind the camera is cut there.
// Places on the screen are worked out here in full (w is 1), so what the next part is given runs evenly over the screen.
const INK = `vec4 ink(vec4 c){ c=clamp(c,0.,1.); return vec4(mix(c.rgb*12.92,1.055*pow(max(c.rgb,vec3(1e-5)),vec3(1./2.4))-.055,step(vec3(.0031308),c.rgb))*c.a,c.a); }`;
const OVER_VS = HEAD + INK + `layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aCa; layout(location=3) in vec4 aCb; layout(location=4) in float aS; uniform mat4 uVP; uniform vec2 uHalf; uniform vec4 uCol; uniform float uKind,uWide,uNear,uMore,uDot,uPx; uniform bool uPlain; out vec2 vP; out vec4 vC; flat out vec2 vL;
void main(){ vec4 a=uVP*vec4(aA,1.),ca=uPlain?vec4(1.):aCa,cb=uPlain?vec4(1.):aCb; vP=vL=vec2(0.); vC=ink(ca*uCol); if(uKind<.5){ a.z-=uNear*(a.w-a.z); gl_Position=a; return; }
 vec4 b=uKind==2.?a:uVP*vec4(aB,1.); vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; float da=a.z+a.w,db=b.z+b.w; if(da<0.&&db<0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
 if(da<0.){ float t=da/(da-db); a=mix(a,b,t); ca=mix(ca,cb,t); } else if(db<0.){ float t=db/(db-da); b=mix(b,a,t); cb=mix(cb,ca,t); }
 vec3 A=a.xyz/a.w,B=b.xyz/b.w,p=A; if(uKind==2.){ float r=aS*.5*(uPx>0.?uPx/a.w:uDot)+uMore; vP=c*(r+1.); p.xy+=vP/uHalf; vL=vec2(r,uWide); }
 else { vec2 d=(B.xy-A.xy)*uHalf; float l=length(d); vec2 t=l<1e-6?vec2(1.,0.):d/l,q=vec2(-t.y,t.x); if(c.x>0.){ p=B; ca=cb; } vC=ink(ca*uCol); if(uKind<2.)p.xy+=q*c.y*uWide/uHalf; else { float w=uWide+1.; p.xy+=(t*c.x+q*c.y)*w/uHalf; vP=vec2(c.x<0.?-w:l+w,c.y*w); vL=vec2(l,uWide); } }
 p.z-=uNear*(1.-p.z); gl_Position=vec4(p,1.); }`;
const OVER_FS = HEAD + `in vec2 vP; in vec4 vC; flat in vec2 vL; out vec4 o; uniform float uKind; uniform int uShape; void main(){ float a=1.; if(uKind==2.){ float r=length(vP); a=uShape==1?vL.y+.5-abs(r-vL.x+vL.y):vL.x+.5-(uShape==2?max(abs(vP.x),abs(vP.y)):r); } else if(uKind>2.)a=vL.y+.5-length(vec2(vP.x-clamp(vP.x,0.,vL.x),vP.y)); o=vC*clamp(a,0.,1.); }`;
// The outline of an object: its shape alone (MASK), then how far each dot is from the nearest dot of it, along the rows and then down the columns (AROUND). Red counts all of the shape, green the part that can be seen.
const MASK_FS = HEAD + `#define GRADS\n` + MATERIALS + INS + `out vec4 o; void main(){ if(mt(vM,3).x==1.){ ${CUT} if(a<mt(vM,2).w)discard; } o=vec4(1.); }`;
const AROUND_FS = HEAD + INK + `in vec2 vUv; out vec4 o; uniform sampler2D uC; uniform float uWide,uDim; uniform bool uDown; uniform vec4 uCol;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),s=textureSize(uC,0); float K=uWide+2.; int n=int(ceil(uWide))+1; vec2 d=vec2(K); for(int i=-n;i<=n;i++){ ivec2 q=p+(uDown?ivec2(0,i):ivec2(i,0)); if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,s)))continue; vec2 t=texelFetch(uC,q,0).rg; if(uDown){ t*=K; d=min(d,sqrt(float(i*i)+t*t)); } else d=min(d,mix(vec2(K),float(abs(i))+1.-t,step(.01,t))); }
 if(!uDown){ o=vec4(d/K,0.,1.); return; } vec2 a=clamp(uWide+1.-d,0.,1.); o=ink(uCol)*clamp(d.x,0.,1.)*max(a.y,a.x*uDim); }`;
// a label, a picture or a bar: one corner and two sides, already placed
const SPRITE_VS = HEAD + `uniform vec4 uAt,uX,uY; uniform float uNear; out vec2 vUv; void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); vUv=vec2(c.x,1.-c.y); vec4 p=uAt+uX*c.x+uY*c.y; p.z-=uNear*(p.w-p.z); gl_Position=p; }`;
const SPRITE_FS = HEAD + INK + `in vec2 vUv; out vec4 o; uniform sampler2D uC; uniform vec4 uCol,uBack; uniform float uFill,uFade; uniform bool uBar; void main(){ o=ink(uCol); if(uBar)o=mix(ink(uBack),o,clamp((uFill-vUv.x)/max(fwidth(vUv.x),1e-6)+.5,0.,1.)); else o*=texture(uC,vUv); o*=uFade; }`;
const COPY_FS = FULLFRAG(`uniform sampler2D uC; uniform vec4 uBox; void main(){ o=texture(uC,uBox.xy+vUv*uBox.zw); }`);
const RESIZE_FS = FULLFRAG(`uniform sampler2D uC; uniform float uLod; void main(){ o=textureLod(uC,vUv,uLod); }`);
const SPEC_FS = FULLFRAG(GGX + `uniform sampler2D uEnv; uniform float uRough,uTop; uniform vec2 uN;
vec2 envUv(vec3 d){ return vec2(atan(d.x,-d.z)/(2.*PI)+.5,acos(clamp(d.y,-1.,1.))/PI); }
void main(){ float p=(vUv.x-.5)*2.*PI,t=vUv.y*PI; vec3 N=vec3(sin(p)*sin(t),cos(t),-cos(p)*sin(t)); if(uRough<=0.){ o=vec4(textureLod(uEnv,vUv,0.).rgb,1.); return; } vec3 T=normalize(cross(abs(N.y)<.9?vec3(0,1,0):vec3(1,0,0),N)),B=cross(N,T); float a=uRough*uRough,w=0.; vec3 s=vec3(0.);
 for(int i=0;i<96;i++){ float u=(float(i)+.5)/96.,v=fract(float(i)*.61803399)*2.*PI,c=sqrt((1.-u)/(1.+(a*a-1.)*u)),q=sqrt(1.-c*c); vec3 H=T*cos(v)*q+B*sin(v)*q+N*c,L=2.*c*H-N; float nl=dot(N,L); if(nl<=0.)continue; float pdf=ggxD(c,a)*.25,lod=.5*log2(uN.x*uN.y/(2.*PI*PI)/(96.*pdf))+.8; s+=min(textureLod(uEnv,envUv(L),clamp(lod,0.,uTop)).rgb,vec3(200.))*nl; w+=nl; } o=vec4(s/max(w,1e-4),1.); }`);

// ---- the path tracer: real light, a ray at a time. One loop, one place that searches and one that shades, so Windows can compile it in reasonable time.
// One output only: Windows gets a program ready for one output ahead of time, and would start again at the first draw for more.
const TRACE_FS = HEAD + UNPACK + MATERIALS + WORLD + 'uniform vec4 uSky;/*BLUR*/' + BEHIND + '/*-*/' + GGX + `
out vec4 o; uniform int uThree,uWhat; uniform sampler2D uVols; uniform sampler3D uGrid; uniform vec3 uGridN; uniform int uVolN,uTrack,uFogB,uCatch,uPart; uniform sampler2D uSeen,uSheen; uniform uint uBits;
vec4 vo(int j,int k){ return texelFetch(uVols,ivec2(k,j),0); }
uniform sampler2D uNodes,uTris,uLights,uEmit,uCdf; uniform usampler2D uVerts,uIdx;
uniform mat4 uCam; uniform vec4 uLens,uOpt,uFloor,uPick; uniform vec2 uRes,uOff,uDof,uCdfN; uniform vec3 uCentre; uniform bool uClearG,uStill; uniform int uSuns; uniform int uFirst,uSpp,uSeed,uBounces,uMax,uLightN,uFloorM;
// uOpt: kind of camera (0 plain, 1 flat, 2 whole sphere, 3 fisheye), near, clamp, world is visible. uPick: chance of world, chance of the light tree. uFloor: height, reach, on, model radius
ivec2 at(int i){ return ivec2(i&4095,i>>12); }
uint uh(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
uint rv(uint x){ x=((x>>1)&0x55555555u)|((x&0x55555555u)<<1); x=((x>>2)&0x33333333u)|((x&0x33333333u)<<2); x=((x>>4)&0x0f0f0f0fu)|((x&0x0f0f0f0fu)<<4); x=((x>>8)&0x00ff00ffu)|((x&0x00ff00ffu)<<8); return (x>>16)|(x<<16); }
uint lk(uint x,uint s){ x^=x*0x3d20adeau; x+=s; x*=(s>>16)|1u; x^=x*0x05526c56u; x^=x*0x53a22864u; return x; }
uint pix,ind,dim; // evenly spread random pairs: a shuffled, scrambled Sobol pattern (after Burley 2020)
vec2 rnd(){ uint s=uh(pix^(dim*0x9e3779b9u)); dim++; uint i=rv(lk(rv(ind),s)); uint p=i; p^=(p>>16)&0xffffu; p^=(p>>8)&0x00ff00ffu; p^=(p>>4)&0x0f0f0f0fu; p^=(p>>2)&0x33333333u; p^=(p>>1)&0x55555555u; return vec2(rv(lk(i,uh(s^0x51633e2du)))>>8,rv(lk(p,uh(s^0x68bc21ebu)))>>8)*(1./16777216.); }
// several pairs from one copy of the code, because every copy costs Windows compile time
void pairs(int n,out vec2 a,out vec2 b,out vec2 c,out vec2 d){ a=b=c=d=vec2(0.); for(int i=0;i<n;i++){ a=b; b=c; c=d; d=rnd(); } }
float tn=0.; int ti=-1; // walls of fog are met one by one along the same ray, so two in the same place are both met: how far it has got, and at which triangle
bool alone=false; // for the light a shadow catcher would get with nothing else there
float hT,hU,hV; int hI,st[${STACK}];
void find(vec3 o,vec3 d,bool any){ hI=-1; vec3 v=1./mix(d,vec3(1e-12),lessThan(abs(d),vec3(1e-12))); int sp=0,r=0;
 for(int g=0;g<6000;g++){
  if(r>=0){ vec4 a=texelFetch(uNodes,at(r*4),0),b=texelFetch(uNodes,at(r*4+1),0),c=texelFetch(uNodes,at(r*4+2),0),e=texelFetch(uNodes,at(r*4+3),0); vec3 p=(a.xyz-o)*v,q=(b.xyz-o)*v,x=min(p,q),y=max(p,q); float n0=max(max(x.x,x.y),max(x.z,0.)),f0=min(min(y.x,y.y),min(y.z,hT))*1.0000004; p=(c.xyz-o)*v; q=(e.xyz-o)*v; x=min(p,q); y=max(p,q); float n1=max(max(x.x,x.y),max(x.z,0.)),f1=min(min(y.x,y.y),min(y.z,hT))*1.0000004;
   int i=int(a.w),j=int(c.w); if(i<0)i=(i+1)*8-int(b.w)-1; if(j<0)j=(j+1)*8-int(e.w)-1; bool h=n0<=f0,k=n1<=f1; if(h&&k){ bool z=n1<n0; st[sp++]=z?i:j; r=z?j:i; continue; } if(h){ r=i; continue; } if(k){ r=j; continue; }
  } else { int z=-r-1,s=z>>3,n=z&7; for(int i=0;i<n;i++){ vec4 a=texelFetch(uTris,at((s+i)*3),0),b=texelFetch(uTris,at((s+i)*3+1),0),c=texelFetch(uTris,at((s+i)*3+2),0); /*CATCH*/if(CATCH&&alone&&b.w<1.5&&c.w<=0.)continue;/*-*/ vec3 h=cross(d,c.xyz); float t=dot(b.xyz,h); if(t==0.)continue; t=1./t; vec3 q=o-a.xyz; float u=dot(q,h)*t; if(u<0.||u>1.)continue; vec3 w=cross(q,b.xyz); float k=dot(d,w)*t; if(k<0.||u+k>1.)continue; float x=dot(c.xyz,w)*t; if(x>0.&&/*FOG*/(x>tn||x==tn&&s+i>ti)&&(x==hT&&s+i<hI||/*-*/x<hT/*FOG*/)/*-*/){ hT=x; hU=u; hV=k; hI=s+i; if(any&&b.w/*CATCH*/-2.*floor(b.w*.5)/*-*/<.5){ hI=-9; return; } } } }
  if(sp==0)break; r=st[--sp]; } }
void frame(vec3 n,out vec3 t,out vec3 b){ float s=n.z>=0.?1.:-1.,a=-1./(s+n.z),c=n.x*n.y*a; t=vec3(1.+s*n.x*n.x*a,s*c,-s*n.x); b=vec3(c,s+n.y*n.y*a,-n.y); }
vec4 lt(int i,int k){ return texelFetch(uLights,ivec2(k,i),0); }
float cdfPdf(vec3 e){ vec2 u=envUv(e); return texelFetch(uCdf,ivec2(min(u*uCdfN,uCdfN-1.)),0).g/(2.*PI*PI*max(sin(u.y*PI),1e-4)); }
float nearby(vec4 c,float w,vec3 p){ vec3 d=c.xyz-p; return w/max(dot(d,d),max(c.w,1e-10)); }
// go down the light tree by chance, mostly towards what is strong and near. q: how likely that was
float area(int i){ return i<0?1.:length(cross(texelFetch(uTris,at(i*3+1),0).xyz,texelFetch(uTris,at(i*3+2),0).xyz))*.5; }
int choose(vec3 p,float x,out float q,out bool tri){ int r=0; q=1.; tri=false; if(!TREE){ if(uSuns>=uLightN)q=0.; return uSuns; } for(int i=0;i<26;i++){ vec4 a=texelFetch(uEmit,at(r*3),0),b=texelFetch(uEmit,at(r*3+1),0),c=texelFetch(uEmit,at(r*3+2),0); float u=nearby(a,c.x,p),v=nearby(b,c.y,p),s=u/max(u+v,1e-30); bool k=x>=s; if(k){ x=(x-s)/(1.-s); q*=1.-s; } else { x/=s; q*=s; } x=min(x,.9999999); if(i==0)tri=k; r=int(k?c.w:c.z); if(r<0)break; } return -r-1; }
// how likely that walk is to end at one given thing
float chance(vec3 p,float way){ int t=int(way),r=0; float q=1.; if(!TREE)return q; for(int i=0;i<26;i++){ vec4 a=texelFetch(uEmit,at(r*3),0),b=texelFetch(uEmit,at(r*3+1),0),c=texelFetch(uEmit,at(r*3+2),0); float u=nearby(a,c.x,p),v=nearby(b,c.y,p),s=u/max(u+v,1e-30); bool k=(t&1)==1; t>>=1; q*=k?1.-s:s; r=int(k?c.w:c.z); if(r<0)break; } return q; }
// which light is wanted: 0 all, 1 2 diffuse, 3 4 glossy, 5 6 let through, 7 given off, 8 the world, 9 10 fog. Odd is direct, even has bounced again
int under=0; bool on(int b){ return !PASS/*PASS*/||uPart==0||(b==0?uPart==7:uPart!=7&&uPart!=8&&(uPart&1)==(b-under==1?1:0))/*-*/; }
// every kind of light follows the very same paths; only its share is kept, so the kinds add up exactly
vec3 part=vec3(1.),share=vec3(1.),fell=vec3(1.); vec3 pt(vec3 c){ return c/*PASS*/*part/*-*/; }
// the sky as the camera sees it, which may be a picture of its own
vec3 sky(vec3 d){ vec2 u=envUv(envTurn(d)); if(SEEN)return textureLod(uSeen,u,0.).rgb; /*BLUR*/if(BLUR)return behind(envTurn(d)); /*-*/return textureLod(uEnv,u,0.).rgb*uSky.rgb; }
float mis(float a,float b){ float x=a*a; return x/(x+b*b); }
vec3 cap(vec3 c){ return uOpt.z>0.?c*min(1.,uOpt.z/max(lum(c),1e-6)):c; }
// all the ordinary (not see-through) light a surface sends from wi to wo, times the cosine; and the chance of choosing wi
struct Surf{ vec3 n,wo,dif,f0,ms; float al,coat,ca,g,ps,pc,nv,ds,hg,kd,ks,sa,se; vec3 sheen; bool fog; };
float lean(float c,float g){ float d=1.+g*g-2.*g*c; return (1.-g*g)/(4.*PI*d*sqrt(d)); } // which way fog turns light (Henyey and Greenstein 1941)
vec4 bounceOf(Surf s,vec3 wi){ /*FOG*/if(FOG&&s.fog){ float p=lean(-dot(s.wo,wi),s.hg); if(PASS)share=vec3(s.kd); return vec4(vec3(p),p); }/*-*/ float nl=dot(s.n,wi); if(nl<=0.)return vec4(0.); vec3 h=normalize(s.wo+wi); float nh=clamp(dot(s.n,h),0.,1.),vh=clamp(dot(s.wo,h),0.,1.); vec3 F=fres(s.f0,vh); float D=ggxD(nh,s.al); vec3 f=s.dif/PI*nl+F*s.ms*D*ggxV(s.nv,nl,s.al)*nl;/*PASS SHEEN*/ vec3 df=s.dif/PI*nl;/*-*/ /*SHEEN*/if(SHEEN&&s.sa>0.){ float t=max(s.sheen.r,max(s.sheen.g,s.sheen.b)),i=1./s.sa,Ds=(2.+i)*pow(max(1.-nh*nh,0.),.5*i)/(2.*PI),u=1.-t*min(s.se,1.); vec3 w=s.sheen*(Ds/(4.*max(nl+s.nv-nl*s.nv,1e-4))*nl/max(s.se,1.)); f=f*u+w; df=df*u+w; }/*-*/ // cloth (after Estevez and Kulla 2017)
  float p=s.ps*D/(2.*(s.nv+ggxL(s.nv,s.al)))+(1.-s.ps)*s.ds*nl/PI; f*=1.-s.g; p*=1.-s.g; if(COAT&&s.coat>0.){ float D2=ggxD(nh,s.ca),fc=s.coat*(.04+.96*pow(1.-vh,5.)); f=f*(1.-fc)+fc*D2*ggxV(s.nv,nl,s.ca)*nl; /*PASS*/df*=1.-fc;/*-*/ p=p*(1.-s.pc)+s.pc*(1.-s.g)*D2/(2.*(s.nv+ggxL(s.nv,s.ca))); } /*PASS*/if(PASS){ share=clamp(df*(1.-s.g)/max(f,vec3(1e-20)),0.,1.); share=share*s.kd+(1.-share)*s.ks; }/*-*/ return vec4(f,p); }
void main(){
 ivec2 fc=ivec2(gl_FragCoord.xy+uOff); pix=uh(uint(fc.x)+uh(uint(fc.y)+uint(uSeed)*7919u)); vec4 S0=vec4(0.);
 vec3 ro=vec3(0.),rd=vec3(0,0,1),thr=vec3(0.),L=vec3(0.),al=vec3(1.),nr=vec3(0.),no=vec3(0.),nd=vec3(0,0,1),nt=vec3(0.),pend=vec3(0.),sig=vec3(0.); float dep=1.,A=0.,lp=0.,np=0.,tmax=0.; int bn=0,nee=0,nn=0,s=0,ps=0,wk=0,nw=0,nf=0; uint bits=0u,nb=0u,pb=0u; int age=0; bool wall=false; vec3 wa=vec3(1.),fr=vec3(0.); float wm=1.; bool fresh=true,sh=false;
 for(int it=0;it<uMax;it++){
  if(fresh){ if(s>=uSpp)break; ind=uint(uFirst+s); dim=0u; s++; fresh=false; sh=false; vec2 a,b,k0,k1; pairs(uThree-1,k0,k1,a,b); a=vec2(a.x<.5?sqrt(2.*a.x)-1.:1.-sqrt(2.-2.*a.x),a.y<.5?sqrt(2.*a.y)-1.:1.-sqrt(2.-2.*a.y)); if(uStill){ a=vec2(0.); b=vec2(0.); } bool hole=false; vec3 q=vec3(uLens.zw+((vec2(fc)+.5+a)/uRes*2.-1.)*uLens.xy,-1.);
   if(PANO&&uOpt.x>1.5){ if(uOpt.x<2.5)rd=vec3(sin(q.x)*cos(q.y),sin(q.y),-cos(q.x)*cos(q.y)); else { float r=length(q.xy); hole=r>uLens.x; rd=r>1e-6?vec3(q.xy/r*sin(r),-cos(r)):vec3(0,0,-1); } ro=rd*uOpt.y; } else if(uOpt.x>.5){ ro=vec3(q.xy,-uOpt.y); rd=vec3(0,0,-1); } else { vec3 e=vec3(0.); rd=q; if(LENS&&uDof.x>0.){ float r=sqrt(b.x)*uDof.x,t=b.y*2.*PI; e=vec3(cos(t)*r,sin(t)*r,0.); rd=q*uDof.y-e; } ro=e+rd*uOpt.y/-rd.z; rd=normalize(rd); } ro=(uCam*vec4(ro,1.)).xyz; rd=normalize(mat3(uCam)*rd);
   thr=vec3(hole?0.:1.); L=vec3(0.); A=0.; al=vec3(1.); nr=vec3(0.); dep=1.; bn=0; nee=0; lp=0.; sig=vec3(0.); tmax=hole?0.:1e30; ps=0; wk=0; nw=0; bits=uBits; nf=0; wall=false; age=0;/*PASS*/ if(PASS){ part=vec3(1.); under=0; }/*-*/ }
  /*FOG PASS*/if(FOG||PASS)age++;/*-*/ /*FOG*/if(FOG){ if(!wall){ tn=0.; ti=-1; } wall=false; }/*-*/ hT=tmax; if(SKIN&&wk>0)hT=-log(1.-rnd().x)*wm+(0./*FOG*/+tn/*-*/); bool fl=false; /*CATCH*/if(CATCH)alone=uCatch==2&&bn>0;/*-*/ find(ro,rd,sh); if(FLOOR&&!alone&&(!SKIN||wk==0)&&uFloor.z>.5&&rd.y<0.&&hI!=-9){ float t=(uFloor.x-ro.y)/rd.y; if(t>(0./*FOG*/+tn/*-*/)&&t<hT&&length((ro+rd*t).xz-uCentre.xz)<uFloor.y&&(SEE||float(uh(pix+ind*31u+uint(PASS?age:it)))*2.3283064e-10>smoothstep(.3,1.,length((ro+rd*t).xz-uCentre.xz)/uFloor.y))){ hT=t; fl=true; hI=-2; } }
  bool miss=hI==-1,done=false; float hg=0.;
/*lamps*/  vec3 lk=vec3(0.); float lz=0.; // light met directly along a path
  if((SUN||AREA||BALL)&&!sh&&(!SKIN||wk==0)&&bn>0&&nee<2){ float gone=distance(ro,fr),hn=0.,hp=0.,hw=-1.; vec3 hE=vec3(0.); for(int i=0;i<uLightN;i++){ if(i>=uSuns){ vec4 h=lt(i,5); vec3 q=h.xyz-ro; float t=dot(q,rd); q-=rd*t; if(h.w<=0.||t<-sqrt(h.w)||dot(q,q)>h.w)continue; } else if(!miss)continue; vec4 a=lt(i,0),b=lt(i,1),c=lt(i,2); int ty=int(a.x); vec3 E=vec3(0.); float pl=0.,hz=1e30; if(SUN&&ty==0){ if(miss&&a.w<1.&&dot(rd,b.xyz)>a.w){ pl=1./(2.*PI*(1.-a.w)); E=c.rgb*pl; } } else if(a.z>0.){ vec3 q=b.xyz-ro; vec4 u=lt(i,3),v=lt(i,4); vec3 n=cross(u.xyz,v.xyz); if(AREA&&ty==3){ float cs=dot(rd,n); if(cs>0.){ float t=dot(q,n)/cs; vec3 p=rd*t-q; float x=dot(p,u.xyz)/a.z,y=dot(p,v.xyz)/a.w; if(t>(0./*FOG*/+tn/*-*/)&&t<hT&&(b.w>.5?x*x+y*y<1.:max(abs(x),abs(y))<1.)){ E=c.rgb*tail(distance(b.xyz,fr),v.a); /*FOG*/if(FOG)hz=t; /*-*/t+=gone; pl=t*t/(cs*a.z*a.w*(b.w>.5?PI:4.)); } } } else if(BALL){ float t=dot(q,rd),d2=dot(q,q); vec3 k=q-rd*t; if(t>0.&&dot(k,k)<a.z*a.z&&t<hT&&d2>a.z*a.z&&(!FOG||t-sqrt(a.z*a.z-dot(k,k))>tn)){ /*FOG*/if(FOG)hz=t-sqrt(a.z*a.z-dot(k,k)); /*-*/q=b.xyz-fr; float s2=min(a.z*a.z/dot(q,q),.9999); pl=(1.+sqrt(1.-s2))/(2.*PI*s2); E=c.rgb/(PI*a.z*a.z)*tail(distance(b.xyz,fr),v.a); if(ty==2)E*=smoothstep(c.a,max(u.a,c.a+1e-4),dot(rd,n)); } } }
     if(pl>0.&&float(uh(pix+ind*97u+uint(i*7+(PASS?age:it))))*2.3283064e-10*++hn<1.){ hE=E;/*FOG*/ if(FOG)lz=hz;/*-*/ hp=pl; hw=i<uSuns?-a.y:a.y; } }
    if(hn>0.){ float w=nee==0?1.:mis(lp,hp*(hw<0.?-hw:uPick.y*chance(fr,hw))); /*FOG*/if(FOG)lk=hE*hn*w; else /*-*/if(on(bn))L+=pt(cap(thr*hE*hn*w)); } } // where lamps overlap, one is taken by lot and counts for all
/*FOG*/  // through fog and smoke: steps of chance to where the light is next turned aside. Shadows only grow fainter on the way.
  if(FOG&&(!SKIN||wk==0)&&hI!=-9){ float Mx=0.; bool even=true; vec3 dn=vec3(0.); for(int j=0;j<uVolN;j++)if(j==0||((bits>>uint(j))&1u)==1u){ vec4 a=vo(j,0),b=vo(j,1); Mx+=b.w; dn+=a.rgb+b.rgb; if(vo(j,2).w>0.)even=false; }
   vec3 tk=thr; if(Mx>0.){ if(sh&&even)pend*=exp(-dn*(min(hT,1e18)-tn)); else { float t=tn; uint h=uh(pix^uh(ind*7919u+uint(age)*104729u+77u)); bool got=false; tk=vec3(0.); int k=0; for(;k<uTrack;k++){
     h=uh(h+0x9e3779b9u); t-=log(1.-float(h>>8)*5.9604644e-8)/Mx; if(!got&&(t>=lz||t>=hT)){ tk=thr; got=true; } if(t>=hT)break; vec4 S=vec4(0.); vec3 X=vec3(0.),G=vec3(0.); vec3 q=ro+rd*t;
     for(int j=0;j<uVolN;j++)if(j==0||((bits>>uint(j))&1u)==1u){ vec4 a=vo(j,0),b=vo(j,1),c=vo(j,2); vec2 d=vec2(1.); if(SMOKE&&c.w>0.){ vec4 w=vec4(q,1.),z=vo(j,6); vec3 u=vec3(dot(vo(j,3),w),dot(vo(j,4),w),dot(vo(j,5),w))*z.xyz; if(any(lessThan(u,vec3(0.)))||any(greaterThan(u,z.xyz)))continue; u=clamp(u,vec3(.5),z.xyz-.5); u.z+=z.w; d=textureLod(uGrid,u/uGridN,0.).rg*vo(j,7).xy; if(c.w<1.5)d.y=d.x; } S+=vec4(a.rgb*d.x,a.w*lum(a.rgb)*d.x); X+=(a.rgb+b.rgb)*d.x; G+=c.rgb*d.y; }
     vec3 N=max(vec3(Mx)-X,vec3(0.)); if(sh){ pend*=N/Mx; if(max(pend.r,max(pend.g,pend.b))<1e-7){ hI=-9; miss=false; break; } continue; }
     vec3 e=thr*G/Mx; if(on(bn))L+=pt(bn>0?cap(e):e); float ws=dot(thr,S.rgb),wn=dot(thr,N); if(ws+wn<=0.||max(thr.r,max(thr.g,thr.b))<1e-5){ done=true; miss=false; break; }
     h=uh(h+0x9e3779b9u); if((float(h>>8)*5.9604644e-8)*(ws+wn)<ws){ thr*=S.rgb*(ws+wn)/(ws*Mx); hg=S.w/max(lum(S.rgb),1e-20); hT=t; hI=-3; miss=false; fl=false; break; } thr*=N*(ws+wn)/(wn*Mx); }
    if(k>=uTrack){ if(sh)pend=vec3(0.); else { done=true; miss=false; } } if(done&&bn==0)A=1.; } }
   if(lz>0.&&on(bn))L+=pt(cap(tk*lk)); }
/*-*//*lampsend*/  if(SKIN&&wk>0&&miss){ // light wandering about under a skin: it bounces and loses a little each time
   ro+=rd*hT; thr*=wa; vec2 r=rnd(); float z=1.-2.*r.x,q=sqrt(max(0.,1.-z*z)); rd=vec3(q*cos(2.*PI*r.y),q*sin(2.*PI*r.y),z); if(wk>6){ float k=min(1.,max(thr.r,max(thr.g,thr.b))); if(rnd().x>k)done=true; else thr/=k; } if(++wk>90)done=true; if(!done)continue; }
  else if(sh&&(miss||hI==-9)){ if(miss&&on(bn))L+=pend/*PASS*/*fell/*-*/; sh=false; if(dot(nt,nt)<=0.)done=true; else { ro=no; rd=nd; thr=nt; lp=np; nee=nn; wk=nw; tmax=1e30; if(FOG)bits=nb; continue; } }
  else if(!sh&&(!SKIN||wk==0)){ // light met directly along a path
   if(miss){ vec3 e=envTurn(rd); if(bn==0){ if(uOpt.w>.5&&(thr.r>0.||FOG&&tmax>0.)){ if(!PASS||uPart==0||uPart==8)L+=thr*sky(rd); A=1.; } else if(FOG&&tmax>0.)A=1.-dot(thr,vec3(1./3.)); } else if(nee<2&&on(bn))L+=pt(cap(thr*textureLod(uEnv,envUv(e),0.).rgb*uEnvK*(ENV&&nee==1&&uPick.x>0.?mis(lp,cdfPdf(e)*uPick.x):1.))); done=true; }
  }
  if(!done){ // a surface
   vec3 p=ro+rd*hT,ng=vec3(0,1,0),n=ng,T=vec3(0.),lift=vec3(0.); vec2 uv=vec2(0.),uv1=vec2(0.); vec4 col=vec4(1.); int ob=0,kind=0; float ts=1.,gw=0.,eps=max(abs(p.x),max(abs(p.y),abs(p.z)))*2e-6+uFloor.w*4e-6; int id=uFloorM;
   /*FOG*/bool/*-*//*NOT FOG*/const bool/*-*/ fog=FOG/*FOG*/&&hI==-3/*-*/; if(FLOOR&&fl){ col.a=1.-smoothstep(.3,1.,length(p.xz-uCentre.xz)/uFloor.y); /*CATCH*/if(CATCH&&uFloor.z>1.5)kind=2;/*-*/ }
   else if(!fog){ vec4 a=texelFetch(uTris,at(hI*3),0),b=texelFetch(uTris,at(hI*3+1),0),c=texelFetch(uTris,at(hI*3+2),0); ng=normalize(cross(b.xyz,c.xyz)); p=a.xyz+b.xyz*hU+c.xyz*hV; gw=c.w; uvec4 q=texelFetch(uIdx,at(int(a.w)),0); kind=int(q.w); n=vec3(0.); col=vec4(0.); for(int k=0;k<uThree;k++){ int v=int(k==0?q.x:k==1?q.y:q.z)*3; float w=k==0?1.-hU-hV:k==1?hU:hV; uvec4 x=texelFetch(uVerts,at(v),0),y=texelFetch(uVerts,at(v+1),0),z=texelFetch(uVerts,at(v+2),0); vec3 m=unDir(x.w); n+=w*m; if(dot(m,ng)<0.)m=-m; lift-=w*min(0.,dot(p-uintBitsToFloat(x.xyz),m))*m; uv+=w*uintBitsToFloat(y.xy); uv1+=w*uintBitsToFloat(z.xy); if(BUMP&&y.z!=0u){ T+=w*unDir(y.z); ts=unSign(y.z); } col+=w*vec4(uvec4(y.w,y.w>>8,y.w>>16,y.w>>24)&255u)/255.; id=int(z.z); ob=int(z.w); }
    n=normalize(n); if(dot(n,ng)<0.)n=-n; } // lift keeps shadow edges smooth on coarse models (after Hanika 2021)
   Mat m=getMat(id,uv,uv1,col,n,T,ts,ob); bool front=dot(ng,rd)<0.; /*FOG*/if(FOG&&!fog&&m.mode==4){ uint b=1u<<uint(mt(id,14).x); pb=bits; bits=front?bits|b:bits&~b; wall=true; tn=hT; ti=hI; continue; } if(FOG&&!fog&&tn>0.&&hT-tn<eps*8.)bits=pb; /* a wall lying on a surface does not come between */ if(fog){ m.base=vec4(1.); m.emit=vec3(0.); m.metal=0.; m.rough=1.; m.trans=0.; m.coat=0.; m.spec=0.; m.mode=0; m.unlit=false; } /*-*/if(!front){ ng=-ng; n=-n; m.ns=-m.ns; lift=vec3(0.); } vec3 wo=-rd; bool ex=SKIN&&wk>0; if(ex){ if(mt(id,13).z<=0.){ ro=p+rd*eps*2.; if(++wk<=90)continue; thr=vec3(0.); } else if(!front){ ng=-ng; n=-n; } wk=0; wo=n; m.base=vec4(1.); m.metal=0.; m.rough=1.; m.trans=0.; m.coat=0.; m.spec=0.; m.emit=vec3(0.); m.mode=0; m.unlit=false; m.ns=n; } // out again: from here it spreads like chalk
   float g=GLASS?m.trans*(1.-m.metal):0.,op=!SEE?1.:m.mode==1?(m.base.a<m.cut?0.:1.):m.mode>=2?m.base.a:1.;
   if(SEE&&!GLASS)op*=1.-.85*m.trans; // the quick tracer looks straight through glass
   if(SEE&&sh){ vec3 pass=vec3(1.-op); if(GLASS&&g>0.&&uClearG)pass+=op*g*m.base.rgb*(1.-fres(vec3(pow((m.ior-1.)/(m.ior+1.),2.)),abs(dot(m.ns,rd)))); if(GLASS&&!front&&m.dens>0.&&!m.thin)pass*=pow(max(m.atten,vec3(1e-4)),vec3(hT*m.dens)); pend*=pass; if(lum(pend)<1e-6||++ps>24){ pend=vec3(0.); tmax=0.; } else tmax-=hT; ro=p+rd*eps*2.; continue; }
   if(SEE&&op<1.&&(op<=0.||(uStill?.5:rnd().x)>=op)){ ro=p+rd*eps*2.; if(++ps>40)done=true; }
   else {
/*from*/    if(GLASS)thr*=exp(-sig*hT); if(bn==0){ A=1.; al=mix(m.base.rgb,vec3(1.),g); nr=m.ns; dep=hT/(hT+uFloor.w); }
/*HOLD CATCH*/    if((HOLD||CATCH)&&bn==0&&!fog&&(kind==1||CATCH&&(kind==2?uCatch==0:uCatch>0))){ done=true; A=0.; if(CATCH&&kind==2&&uOpt.w>.5){ if(!PASS||uPart==0||uPart==8)L+=thr*sky(rd); A=1.; } } // cut out, or standing in for real ground
    else /*-*/if(BARE&&m.unlit){ if(on(bn))L+=pt(thr*m.base.rgb); done=true; }
    else { if(lum(m.emit)>0.&&nee<2){ vec3 e=thr*m.emit; if(TRI&&nee==1&&gw>0.&&uPick.y>0.){ vec3 z=p-fr; e*=mis(lp,uPick.y*chance(fr,gw-1.)*dot(z,z)/max(abs(dot(ng,rd))*area(hI),1e-12)); } if(on(bn))L+=pt(bn>0?cap(e):e); if(bn==0)al=max(al,min(m.emit,vec3(1.))); }
     if(++bn>uBounces)done=true;
     else { Surf f; float fa=dot(m.ns,wo); f.n=fa>.02?m.ns:normalize(m.ns+wo*(.02-fa)); f.wo=wo; f.ds=1.; f.nv=max(dot(f.n,f.wo),1e-3); f.al=m.rough*m.rough; vec3 f0d=min(pow((m.ior-1.)/(m.ior+1.),2.)*m.specC*m.spec,vec3(1.)); f.f0=mix(f0d,m.base.rgb,m.metal); vec2 ab=envBrdf(f.nv,m.rough); f.ms=1.+f.f0*(1./(ab.x+ab.y)-1.); f.dif=m.base.rgb*(1.-m.metal)*(1.-min(vec3(1.),f.f0*ab.x+ab.y)); f.g=g; f.coat=COAT?m.coat*(1.-g):0.; f.ca=m.coatR*m.coatR; float ls=lum(f.f0*ab.x+ab.y),ld=lum(f.dif); f.ps=clamp(ls/max(ls+ld,1e-6),.1,ld<=1e-5?1.:.9); float ss=!SKIN||ex||fog?0.:mt(id,13).z; /*FOG*/f.fog=fog; f.hg=hg;/*-*/ f.kd=f.ks=1.; float kt=1.; /*PASS*/if(PASS&&bn==1&&uPart>0){ f.kd=fog?(uPart>8?1.:0.):uPart<3?1.:0.; f.ks=uPart==3||uPart==4?1.:0.; kt=uPart==5||uPart==6?1.:0.; }/*-*/ /*SHEEN*/f.sa=0.; f.se=0.; f.sheen=vec3(0.); if(SHEEN&&!fog){ vec4 q=mt(id,15); if(q.a>0.&&max(q.r,max(q.g,q.b))>0.){ f.sheen=q.rgb; f.sa=q.a*q.a; f.se=textureLod(uSheen,vec2(sqrt(f.nv),q.a),0.).r; f.ps=min(f.ps,.6); } }/*-*/ if(SKIN&&ss>0.){ f.ds=0.; f.dif=vec3(0.); } f.pc=f.coat>0.?clamp(f.coat*(.04+.96*pow(1.-f.nv,5.))*2.,.1,.5):0.;
      vec3 org=p+lift+ng*eps,wl=vec3(0,1,0); pend=vec3(0.); float dl=1e30,pl=0.; vec3 E=vec3(0.); bool delta=false,go=false; vec2 k,r,c,r1; pairs(g<1.?uThree+1:uThree-1,k,r,c,r1);
      if(g<1.){ // send a feeler to one light
       if(ENV&&k.x<uPick.x){ int lo=0,hi=int(uCdfN.y)-1; for(;lo<hi;){ int q=(lo+hi)>>1; if(texelFetch(uCdf,ivec2(q,int(uCdfN.y)),0).r<=r.y)lo=q+1; else hi=q; } int y=lo; lo=0; hi=int(uCdfN.x)-1; for(;lo<hi;){ int q=(lo+hi)>>1; if(texelFetch(uCdf,ivec2(q,y),0).r<=r.x)lo=q+1; else hi=q; } vec2 u=(vec2(lo,y)+fract(r*vec2(4099.,8191.)+k.y))/uCdfN; float a=(u.x-.5)*2.*PI,t=u.y*PI; wl=envBack(vec3(sin(a)*sin(t),cos(t),-cos(a)*sin(t))); E=textureLod(uEnv,u,0.).rgb*uEnvK; pl=texelFetch(uCdf,ivec2(lo,y),0).g/(2.*PI*PI*max(sin(t),1e-4))*uPick.x; }
       else { float q=0.; bool tri=false; int t=0; if(k.x<uPick.x+uPick.y){ t=choose(org,k.y,q,tri); q*=uPick.y; } else if(SUN){ float c=uPick.x+uPick.y; for(int j=0;j<uSuns;j++){ float w=lt(j,0).y; if(w<=0.)continue; t=j; q=w; c+=w; if(k.x<c)break; } } pl=q;
        if(TRI&&tri){ vec4 a=texelFetch(uTris,at(t*3),0),b=texelFetch(uTris,at(t*3+1),0),c=texelFetch(uTris,at(t*3+2),0); float sr=sqrt(r.x); vec2 w=vec2(sr*(1.-r.y),r.y*sr); vec3 z=a.xyz+b.xyz*w.x+c.xyz*w.y-org; float d=length(z); wl=z/d; dl=d*.9999-eps*2.; uvec4 ix=texelFetch(uIdx,at(int(a.w)),0); vec2 tu=vec2(0.); int mi=0,mo=0; for(int j=0;j<uThree;j++){ int v=int(j==0?ix.x:j==1?ix.y:ix.z)*3; tu+=(j==0?1.-w.x-w.y:j==1?w.x:w.y)*uintBitsToFloat(texelFetch(uVerts,at(v+1),0).xy); uvec4 y=texelFetch(uVerts,at(v+2),0); mi=int(y.z); mo=int(y.w); } E=mt(mi,1).rgb; vec4 tx=mt(mi,10); if(tx.x>=0.)E*=textureLod(uTexC,vec3(uvFix(tx,uvAt(mi,mo,tu,uTexN.x),uTexN.x),tx.x),0.).rgb; pl*=d*d*2./max(abs(dot(cross(b.xyz,c.xyz),wl)),1e-12); }
        else if((SUN||AREA||BALL)&&q>0.){ int i=t; vec4 a=lt(i,0),b=lt(i,1),e=lt(i,2),u=lt(i,3),v=lt(i,4); int ty=int(a.x); vec3 z=b.xyz-org,ln=cross(u.xyz,v.xyz); E=e.rgb*tail(length(z),v.a); if(AREA&&ty==3){ vec2 q=r*2.-1.; if(b.w>.5){ float h=sqrt(r.x),t=r.y*2.*PI; q=h*vec2(cos(t),sin(t)); } z+=u.xyz*q.x*a.z+v.xyz*q.y*a.w; float d=length(z); wl=z/d; dl=d-eps*2.; float cs=dot(wl,ln); pl=cs>0.?pl*d*d/(cs*a.z*a.w*(b.w>.5?PI:4.)):0.; }
         else if(SUN||BALL){ float cm,s2; vec3 ax; if(SUN&&(!BALL||ty==0)){ ax=b.xyz; cm=a.w; delta=cm>=1.; s2=1.-cm*cm; if(!delta)E/=2.*PI*(1.-cm); } else { float d=max(length(z),a.z*1.001+1e-9); ax=z/d; dl=max(0.,d-a.z-eps*2.); delta=a.z<=0.; E/=delta?d*d:PI*a.z*a.z; s2=min(a.z*a.z/(d*d),.9999); cm=sqrt(1.-s2); } wl=ax; if(!delta){ float om=s2/(1.+cm),ct=1.-r.x*om,sn=sqrt(max(0.,1.-ct*ct)),t=r.y*2.*PI; vec3 x,y; frame(ax,x,y); wl=normalize(x*cos(t)*sn+y*sin(t)*sn+ax*ct); pl/=2.*PI*om; } }
         if(BALL&&ty==2)E*=smoothstep(e.a,max(u.a,e.a+1e-4),dot(wl,ln)); if(v.a<0.)dl=0.; } }
       }
      // where the path goes next
      r=r1; nt=vec3(0.); np=0.; nn=1; nw=0; no=org; if(FOG)nb=bits; fr=org; bool gl=GLASS&&c.x<g,ct1=false; float al2=f.al,cy=c.y; if(!gl&&COAT){ if(cy<f.pc){ al2=f.ca; ct1=true; } else cy=(cy-f.pc)/(1.-f.pc); } vec3 X,Y,h,wi; frame(f.n,X,Y); { vec3 q=normalize(vec3(al2*dot(f.wo,X),al2*dot(f.wo,Y),f.nv)); float t=2.*PI*r.x,z=(1.-r.y)*(1.+q.z)-q.z,sn=sqrt(clamp(1.-z*z,0.,1.)); vec3 e=vec3(sn*cos(t),sn*sin(t),z)+q; e=normalize(vec3(al2*e.xy,max(e.z,1e-6))); h=X*e.x+Y*e.y+f.n*e.z; } // visible facets (after Dupuy and Benyoub 2023)
/*FOG*/      if(FOG&&fog){ float z=abs(hg)<1e-3?1.-2.*r.x:0.,q=(1.-hg*hg)/(1.-hg+2.*hg*r.x); if(abs(hg)>=1e-3)z=clamp((1.+hg*hg-q*q)/(2.*hg),-1.,1.); q=sqrt(max(0.,1.-z*z)); frame(rd,X,Y); wi=X*cos(2.*PI*r.y)*q+Y*sin(2.*PI*r.y)*q+rd*z; go=true; }
      else /*-*/if(GLASS&&gl){ float et=m.thin||front?1./m.ior:m.ior,co=clamp(dot(f.wo,h),0.,1.),k=1.-et*et*(1.-co*co),F=1.; if(k>0.){ float t=sqrt(k),e=1./et,a=(co-e*t)/(co+e*t),b=(t-e*co)/(t+e*co); F=min(1.,.5*(a*a+b*b)*m.spec); } nn=nee>0&&uClearG?2:0; if(cy<F){ wi=reflect(rd,h); if(dot(wi,ng)>0.)nt=thr*(k>0.?m.specC:vec3(1.)); nn=0; } else if(m.thin){ wi=reflect(rd,h); wi=m.rough<.05?rd:normalize(wi-2.*dot(wi,ng)*ng); if(dot(wi,ng)<0.)nt=thr*m.base.rgb; no=p-ng*eps*2.; } else { wi=normalize(et*rd+(et*co-sqrt(k))*h); if(dot(wi,ng)<0.)nt=thr*sqrt(m.base.rgb); sig=front&&m.dens>0.?-log(max(m.atten,vec3(1e-4)))*m.dens:vec3(0.); no=p-ng*eps*2.; } float nl=abs(dot(f.n,wi)); nt*=2.*nl/max(1e-6,nl+ggxL(nl,al2)); }
      else if(SKIN&&ss>0.&&!ct1&&cy>=f.ps){ float q=sqrt(r.x),t=2.*PI*r.y; vec3 A=m.base.rgb; wi=-normalize(X*q*cos(t)+Y*q*sin(t)+f.n*sqrt(max(0.,1.-r.x))); if(dot(wi,ng)<0.)nt=thr*(1.-m.metal)*(1.-min(vec3(1.),f.f0*ab.x+ab.y))/((1.-f.ps)*(1.-f.pc)); no=p-ng*eps*2.; nw=1; wm=ss; wa=1.-exp(-5.09406*A+2.61188*A*A-4.31805*A*A*A); }
      else { if(COAT&&ct1||cy<f.ps)wi=reflect(-wo,h); else { float q=sqrt(r.x),t=2.*PI*r.y; wi=normalize(X*q*cos(t)+Y*q*sin(t)+f.n*sqrt(max(0.,1.-r.x))); } go=dot(wi,ng)>0.; }
      /*PASS*/if(PASS){ fell=part; if(bn==1){ part=vec3(GLASS&&gl?kt:nw>0?f.kd:0.); under=nw>0?1:0; } }/*-*/
      for(int j=0;j<uThree-1;j++)if(j==0?pl>0.&&(fog||dot(wl,ng)>0.):go){ vec4 b=bounceOf(f,j==0?wl:wi); if(b.a>0.){ if(j==0){ pend=thr*b.rgb*E/pl*(delta?1.:mis(pl,b.a)); if(bn>1)pend=cap(pend);/*PASS*/ else if(PASS)fell=share;/*-*/ } else { nt=thr*b.rgb/b.a; np=b.a;/*PASS*/ if(PASS&&bn==1)part=share;/*-*/ } } } // both answers from one copy of the sum
      /*FOG*/if(fog&&++nf>uFogB)bn=uBounces;/*-*/ // the next thing met is the last
      nd=wi; if(bn>3){ float q=clamp(max(nt.r,max(nt.g,nt.b)),.05,1.); if(rnd().x>q)nt=vec3(0.); else nt/=q; }
      if(lum(pend)>1e-7){ sh=true; ps=0; ro=org; rd=wl; tmax=dl; } else if(dot(nt,nt)<=0.)done=true; else { ro=no; rd=nd; thr=nt; lp=np; nee=nn; wk=nw; tmax=1e30; }
     } }/*to*/ } }
  if(done){ /*CATCH*/if(CATCH&&uCatch>0&&bn==0){ L=vec3(0.); A=0.; }/*-*/ if(any(isnan(L))||any(isinf(L)))L=vec3(0.); /*sum*/S0+=vec4(L,A);/*end*/ fresh=true; } }
 if(!fresh){ /*sum*/S0+=vec4(L,A);/*end*/ }
 o=S0; }`;
// the same rays, stopped at the first surface: its colour, or which way it faces and how far off it is. The grain cleaner steers by these.
const GUIDE_FS = TRACE_FS.replace(/\/\*from\*\/[^]*?\/\*to\*\//, 'al=mix(m.base.rgb,vec3(1.),g); if(!m.unlit)al=max(al,min(m.emit,vec3(1.))); nr=m.ns; dep=hT/(hT+uFloor.w); if(uWhat==2)nr=vec3(uOpt.x>1.5?length(p-uCam[3].xyz):dot(p-uCam[3].xyz,-uCam[2].xyz),fl?0:ob+1,fl?0:id+1); if(PASS&&uWhat>3){ float v=clamp(abs(dot(m.ns,wo)),1e-3,1.); vec2 ab=envBrdf(v,m.rough); vec3 f0=mix(min(pow((m.ior-1.)/(m.ior+1.),2.)*m.specC*m.spec,vec3(1.)),m.base.rgb,m.metal),Fe=min(vec3(1.),f0*ab.x+ab.y); al=m.unlit||(HOLD&&kind==1)?vec3(0.):uWhat==4?m.base.rgb*(1.-m.metal)*(1.-Fe)*(1.-g):uWhat==5?(f0*ab.x+ab.y)*(1.+f0*(1./(ab.x+ab.y)-1.))*(1.-g)+m.coat*(1.-g)*(.04+.96*pow(1.-v,5.)):m.base.rgb*g; } done=true;').replace(/\/\*sum\*\/.*?\/\*end\*\//g, 'S0+=uWhat==0?vec4(al,1.):uWhat==1?vec4(nr,dep):uWhat==2?vec4(nr,dep<1.?1.:0.):dep<1.?vec4(al,1.):vec4(0.);').replace(/\/\*lamps\*\/[^]*?\/\*lampsend\*\//, '');
// takes grain out of a rough picture: widening blurs that stop at edges, and do less as the picture settles
// Samples go into two piles. Where the piles disagree is grain, not detail, so that is how much each place may be smoothed.
const CLEAN0_FS = FULLFRAG(`uniform sampler2D uS,uS2,uA,uN; uniform vec4 uCount; float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),z=textureSize(uS,0)-1; float n=uCount.x+uCount.y; vec3 a=texelFetch(uA,p,0).rgb/uCount.z+.05,c=(texelFetch(uS,p,0).rgb+texelFetch(uS2,p,0).rgb)/n/a; float v=0.; if(uCount.y>0.){ float w=0.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ ivec2 k=clamp(p+ivec2(x,y),ivec2(0),z); vec3 b=texelFetch(uA,k,0).rgb/uCount.z+.05; float d=lum((texelFetch(uS,k,0).rgb/uCount.x-texelFetch(uS2,k,0).rgb/uCount.y)/b),g=exp(-float(x*x+y*y)*.35); v+=g*min(d*d,16.); w+=g; } v/=w*(1./uCount.x+1./uCount.y)*n; }
 if(n<12.){ float m=0.,q=0.,w=0.; vec3 r=texelFetch(uN,p,0).xyz; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ ivec2 k=clamp(p+ivec2(x,y),ivec2(0),z); vec3 e=texelFetch(uN,k,0).xyz; float g=dot(r,e)>=.8*dot(r,r)?1.:0.,t=lum((texelFetch(uS,k,0).rgb+texelFetch(uS2,k,0).rgb)/n/(texelFetch(uA,k,0).rgb/uCount.z+.05)); m+=t*g; q+=t*t*g; w+=g; } m/=max(w,1.); v=max(v,max(0.,q/max(w,1.)-m*m)); } o=vec4(c,v); }`);
const CLEAN_FS = FULLFRAG(`uniform sampler2D uC,uN; uniform float uCount,uK; uniform int uStep; float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),z=textureSize(uC,0); vec4 c=texelFetch(uC,p,0),n=texelFetch(uN,p,0)/uCount; float nl=length(n.xyz),l=lum(c.rgb),va=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)va+=(x==0?2.:1.)*(y==0?2.:1.)*texelFetch(uC,clamp(p+ivec2(x,y),ivec2(0),z-1),0).a; float sd=uK*sqrt(va/16.)+1e-5,w=1.,gz=max(abs(dFdx(n.w)),abs(dFdy(n.w))); vec4 s=c;
 for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ if(x==0&&y==0)continue; ivec2 q=p+ivec2(x,y)*uStep; if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,z)))continue; vec4 d=texelFetch(uC,q,0),m=texelFetch(uN,q,0)/uCount; float k=(x==0?.375:abs(x)==1?.25:.0625)*(y==0?.375:abs(y)==1?.25:.0625)/.140625,ml=length(m.xyz),a=nl<.05||ml<.05?(abs(nl-ml)<.05?1.:0.):pow(max(0.,dot(n.xyz,m.xyz)/(nl*ml)),64.),b=exp(-abs(m.w-n.w)/(.004+gz*float(uStep)*length(vec2(x,y)))),e=exp(-abs(lum(d.rgb)-l)/sd); k*=a*b*e; s+=vec4(d.rgb*k,d.a*k*k); w+=k; } o=vec4(s.rgb/w,s.a/(w*w)); }`);
const SHOW_FS = FULLFRAG(VIEW + `uniform sampler2D uX1,uX2; uniform bool uCaught; uniform sampler2D uS,uS2,uA,uC; uniform vec4 uCount; uniform float uClean; uniform vec4 uBack; void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 s=(texelFetch(uS,p,0)+texelFetch(uS2,p,0))/(uCount.x+uCount.y); vec3 c=s.rgb; if(uClean>0.)c=mix(c,texelFetch(uC,p,0).rgb*(texelFetch(uA,p,0).rgb/uCount.z+.05),uClean); float a=clamp(s.a,0.,1.); if(uCaught){ vec4 w=texelFetch(uX1,p,0),q=texelFetch(uX2,p,0); vec3 l=vec3(.2126,.7152,.0722); float k=dot(q.rgb,l),d=k>0.?(w.a/(uCount.x+uCount.y))*(1.-clamp(dot(w.rgb,l)/k,0.,1.)):0.; if(a>.999)c*=1.-d; a=min(a+d,1.); } if(uBack.a>.5){ c+=uBack.rgb*(1.-a); a=1.; } o=uView==4?vec4(c,a):vec4(look(c/max(a,1e-4))*a,a); }`);
// The same finish with bloom and grading in it. These are programs of their own, so a picture that asks for neither is drawn exactly as before.
const MORE = VIEW.replace('vec3 look(vec3 c){', 'vec3 plain(vec3 c){') + `
uniform bool uGrade; uniform sampler2D uGlow; uniform vec3 uTone,uTint; uniform vec4 uSpot; uniform float uGlowK; float aura=0.; // a page lays pictures over each other in display colours, so a glow on a clear background needs more cover than it has light
vec4 bloom(vec4 c){ if(uGlowK<=0.)return c; vec3 b=texture(uGlow,uSpot.xy+vUv*uSpot.zw).rgb*uGlowK; float g=min(1.,max(b.r,max(b.g,b.b))*uExp),k=1.-c.a; aura=k*(pow(g,1./2.2)-g); return vec4(c.rgb+b,c.a+k*g); }
vec3 look(vec3 c){ if(!uGrade||uView==4)return plain(c); c=max(c,vec3(0.))*uExp*uTint; c=.18*pow(max(c,vec3(1e-6))/.18,vec3(uTone.x)); c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,uTone.y),vec3(0.)); c*=1.-uTone.z*smoothstep(.25,1.05,length((uSpot.xy+vUv*uSpot.zw)*2.-1.)*.7071); return plain(c/uExp); }
`;
const put1 = (s, a, b) => { if (!s.includes(a)) throw Error('A shader has changed: ' + a); return s.replace(a, () => b); };
const JOIN2_FS = put1(put1(put1(JOIN_FS, VIEW, MORE + 'uniform sampler2D uP;'), ' c=c+(1.-c.a)*bg; vec3 r=', ' { vec4 p=texture(uP,vUv); c=p+(1.-p.a)*c; } c=bloom(c+(1.-c.a)*bg); vec3 r='), ' o=vec4(r*c.a,c.a); }', ' c.a=min(1.,c.a+aura); o=vec4(r*c.a,c.a); }'); // uP: particles, which go in front of soft corners and behind nothing
const GRADE_FS = FULLFRAG(MORE + `uniform sampler2D uC; void main(){ vec4 c=bloom(texelFetch(uC,ivec2(gl_FragCoord.xy),0)); vec3 r=look(c.rgb/max(c.a,1e-4)); c.a=min(1.,c.a+aura); o=vec4(r*c.a,c.a); }`);
// Spreading light. Step 0 keeps what is brighter than the threshold, 1 goes to half the size (13 looks), 2 comes back up (9 looks). After Jimenez, "Next generation post processing in Call of Duty", 2014.
const GLOW_FS = FULLFRAG(`uniform sampler2D uC; uniform vec2 uE,uBox; uniform vec3 uCut; uniform int uStep;
vec3 at(float x,float y){ vec3 c=texture(uC,clamp(vUv*uBox+vec2(x,y)*uE,vec2(0.),uBox-uE*.5)).rgb; if(uStep==0){ if(!(c.r>=0.&&c.g>=0.&&c.b>=0.))return vec3(0.); float l=max(c.r,max(c.g,c.b))*uCut.y,k=uCut.x*.2,s=clamp(l-uCut.x+k,0.,2.*k); s=s*s/(4.*k+1e-5); c*=max(s,l-uCut.x)/max(l,1e-5)*min(1.,uCut.z/max(l,1e-5)); } return c; }
void main(){ if(uStep==0){ o=vec4((at(-.5,-.5)+at(.5,-.5)+at(-.5,.5)+at(.5,.5))*.25,1.); return; }
 if(uStep==1){ vec3 c=at(0.,0.)*.125+(at(-1.,-1.)+at(1.,-1.)+at(-1.,1.)+at(1.,1.))*.125+(at(-2.,-2.)+at(2.,-2.)+at(-2.,2.)+at(2.,2.))*.03125+(at(0.,-2.)+at(-2.,0.)+at(2.,0.)+at(0.,2.))*.0625; o=vec4(c,1.); return; }
 o=vec4((at(0.,0.)*4.+(at(-1.,0.)+at(1.,0.)+at(0.,-1.)+at(0.,1.))*2.+at(-1.,-1.)+at(1.,-1.)+at(-1.,1.)+at(1.,1.))/16.*uCut.x,1.); }`);
// Particles. Each is three texels: where it began and when, how it set off and how long it lives, and four numbers of its own. Where it is now follows from those, so any moment can be drawn without the ones before it.
const MOTE_VS = HEAD + `layout(location=7) in uint aI; uniform sampler2D uD; uniform mat4 uVP,uAt; uniform vec4 uEye; uniform vec3 uX,uY,uFwd,uPull; uniform float uNow,uDrag,uStretch,uSpin,uWander,uVary; uniform int uFirst,uCap,uColN,uSizeN; uniform bool uSorted; uniform vec4 uCols[8]; uniform float uSizes[8]; out vec2 vUv; out vec4 vC; out float vZ;
void main(){ gl_Position=vec4(2.,2.,2.,1.); vUv=vec2(0.); vC=vec4(0.); vZ=0.; int i=uSorted?int(aI):(uFirst+gl_InstanceID)%uCap; ivec2 q=ivec2((i&511)*3,i>>9); vec4 a=texelFetch(uD,q,0),b=texelFetch(uD,q+ivec2(1,0),0),r=texelFetch(uD,q+ivec2(2,0),0);
 float t=uNow-a.w; if(t<0.||t>=b.w)return; float f=uDrag<1e-3?t:(1.-exp(-uDrag*t))/uDrag,h=uDrag<1e-3?t*t*.5:(t-f)/uDrag; vec3 p=a.xyz+b.xyz*f+uPull*h,v=b.xyz*(1.-uDrag*f)+uPull*f; vec2 w=r.zw*6.2831853,s=2.1*t*(.7+.6*r.wz); p+=uWander*vec3(sin(w.x+s.x)-sin(w.x),0.,sin(w.y+s.y)-sin(w.y));
 float l=t/b.w,k=l*float(uColN-1); int j=min(int(k),7); vC=mix(uCols[j],uCols[min(j+1,uColN-1)],k-float(j)); k=l*float(uSizeN-1); j=min(int(k),7); float z=mix(uSizes[j],uSizes[min(j+1,uSizeN-1)],k-float(j))*(1.-uVary*r.x); if(z<=0.||vC.a<=0.)return;
 p=(uAt*vec4(p,1.)).xyz; v=mat3(uAt)*v; vZ=dot(p-uEye.xyz,uFwd); if(uEye.w>.5){ if(vZ<=0.)return; vC.a*=clamp(vZ/z-.25,0.,1.); }
 vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); vUv=vec2(c.x,1.-c.y); c-=.5; vec2 e; if(uStretch>0.){ vec2 d=vec2(dot(v,uX),dot(v,uY)); float n=length(d); d=n<1e-6?vec2(0.,1.):d/n; e=vec2(d.y,-d.x)*c.x*z+d*c.y*(z+n*uStretch); } else { float g=uSpin!=0.?r.y*6.2831853+uSpin*(r.w*2.-1.)*t:0.; vec2 d=vec2(cos(g),sin(g)); e=z*vec2(d.x*c.x-d.y*c.y,d.y*c.x+d.x*c.y); }
 vec4 P=uVP*vec4(p+uX*e.x+uY*e.y,1.); P.z=clamp(P.z,-P.w,P.w); gl_Position=P; }`; // the near and far edges fit the model, and particles may be outside them
const MOTE_FS = HEAD + VIEW + `in vec2 vUv; in vec4 vC; in float vZ; out vec4 o; uniform sampler2D uC,uGeo; uniform bool uPic,uInk,uAdd,uClear; uniform float uSoft;
void main(){ vec4 c=vC; if(uPic)c*=texture(uC,vUv); else { vec2 p=vUv*2.-1.; float d=1.-dot(p,p); if(d<=0.)discard; c.a*=d*d; }
 if(uSoft>0.){ float g=abs(texelFetch(uGeo,ivec2(gl_FragCoord.xy),0).w),k=g-vZ; if(g>0.&&k>-.1*uSoft)c.a*=clamp(k/uSoft,0.,1.); } // further behind than that, it is seen through glass
 vec3 l=uInk?look(c.rgb):c.rgb; l*=c.a; o=vec4(l,uAdd?(uClear?min(1.,max(l.r,max(l.g,l.b))):0.):c.a); }`;
// Bones: a corner at rest in, the same corner bent out, in the form of the list everything is drawn from.
const BEND_VS = HEAD + UNPACK + `layout(location=0) in vec3 aP; layout(location=1) in uint aN; layout(location=2) in vec2 aU; layout(location=3) in uint aT; layout(location=4) in uint aC; layout(location=5) in vec2 aV; layout(location=6) in uvec4 aJ; layout(location=7) in vec4 aW; uniform sampler2D uBones; uniform int uFrom,uCount,uMatNo,uObjNo; uniform float uTurned;
out vec3 oP; flat out uint oN; out vec2 oU; flat out uint oT,oC; out vec2 oV; flat out uint oM,oO;
uint packDir(vec3 v,float s){ v/=max(abs(v.x)+abs(v.y)+abs(v.z),1e-30); vec2 e=v.xy; if(v.z<0.)e=(1.-abs(v.yx))*vec2(v.x<0.?-1.:1.,v.y<0.?-1.:1.); ivec2 q=ivec2(round(e*32767.)); return uint(q.x&65535)|uint((q.y&65534)|(s<0.?1:0))<<16; }
void bone(int j,float w,inout vec4 a,inout vec4 b,inout vec4 c){ int i=uFrom+j; ivec2 q=ivec2(i%341*3,i/341); a+=w*texelFetch(uBones,q,0); b+=w*texelFetch(uBones,q+ivec2(1,0),0); c+=w*texelFetch(uBones,q+ivec2(2,0),0); }
void main(){ vec4 a=vec4(0.),b=a,c=a; float s=0.; for(int i=0;i<4;i++){ int j=int(aJ[i]); if(aW[i]>0.&&j<uCount){ s+=aW[i]; bone(j+1,aW[i],a,b,c); } } if(s>0.){ a/=s; b/=s; c/=s; } else bone(0,1.,a,b,c);
 vec4 p=vec4(aP,1.); oP=vec3(dot(a,p),dot(b,p),dot(c,p)); vec3 n=unDir(aN); oN=packDir(uTurned*vec3(dot(cross(b.xyz,c.xyz),n),dot(cross(c.xyz,a.xyz),n),dot(cross(a.xyz,b.xyz),n)),1.); if(aT==0u)oT=0u; else { vec3 t=unDir(aT); oT=packDir(vec3(dot(a.xyz,t),dot(b.xyz,t),dot(c.xyz,t)),uTurned*unSign(aT)); }
 oU=aU; oV=aV; oC=aC; oM=uint(uMatNo); oO=uint(uObjNo); gl_Position=vec4(0.); }`;
const NONE_FS = HEAD + 'void main(){}';
