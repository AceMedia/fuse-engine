// ---- the stage: a scene of things that change every frame, for games. Each thing keeps its own corners and pictures on the card, so moving, showing or hiding one costs next to nothing,
// and a game may add its own lines to how a surface looks and how it is lit. What it draws goes through the same corner shading, outlines, looks and stylised modes as everything else.
// It reads plain objects: { visible, children, matrixWorld: { elements }, geometry: { index, attributes }, material } and so on, whoever made them.
const PLACES = ['position', 'normal', 'uv', 'uv1', 'color', 'skinIndex', 'skinWeight', 'instanceMatrix', null, null, null, 'instanceColor']; // where each list of corners is plugged in; a game's own names take the last four
const STAGE_VS = (o, k) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
${o.defs}
in vec3 position,normal; in vec2 uv,uv1; in vec4 color,skinIndex,skinWeight; in mat4 instanceMatrix; in vec3 instanceColor;
uniform mat4 modelMatrix,uVP,uV; uniform vec4 uSnap; uniform vec3 uEye; uniform mat3 uMapT,uOwnT; uniform float uSize,uTall; uniform vec4 uPaint; uniform vec3 uFwd;
out vec3 vW,vN; out vec2 vMapUv,vOwnUv,vUv0,vUv1; out vec4 vColor; out float vDeep;
#ifdef MORPH
uniform sampler2D uMorph; uniform float uMorphK[MORPH]; uniform int uMorphN;
vec3 morphAt(int t,int s){ int i=(t*2+s)*uMorphN+gl_VertexID; return texelFetch(uMorph,ivec2(i&1023,i>>10),0).xyz; }
#endif
#ifdef USE_SKINNING
uniform sampler2D uBones; uniform mat4 uBind,uBindInv;
mat4 getBoneMatrix(float f){ int i=int(f)*4; return mat4(texelFetch(uBones,ivec2(i,0),0),texelFetch(uBones,ivec2(i+1,0),0),texelFetch(uBones,ivec2(i+2,0),0),texelFetch(uBones,ivec2(i+3,0),0)); }
#endif
${k.vpars || ''}
void main(){
 vec3 transformed=position,objectNormal=normal; vUv0=uv; vUv1=uv1;
 vMapUv=(uMapT*vec3(MAP_UV,1.)).xy; vOwnUv=(uOwnT*vec3(uv,1.)).xy;
 vColor=vec4(1.);
#ifdef USE_COLOR
 vColor=color;
#endif
#ifdef USE_ICOLOR
 vColor.rgb*=instanceColor;
#endif
 ${k.begin || ''}
#ifdef MORPH
 for(int i=0;i<MORPH;i++)if(uMorphK[i]!=0.){ transformed+=morphAt(i,0)*uMorphK[i]; objectNormal+=morphAt(i,1)*uMorphK[i]; }
#endif
#ifdef USE_SKINNING
 { mat4 b=skinWeight.x*getBoneMatrix(skinIndex.x)+skinWeight.y*getBoneMatrix(skinIndex.y)+skinWeight.z*getBoneMatrix(skinIndex.z)+skinWeight.w*getBoneMatrix(skinIndex.w); b=uBindInv*b*uBind; transformed=(b*vec4(transformed,1.)).xyz; objectNormal=mat3(b)*objectNormal; }
#endif
 mat4 M=modelMatrix;
#ifdef USE_INSTANCING
 M=M*instanceMatrix;
#endif
 vec4 wq=M*vec4(transformed,1.); vW=wq.xyz; mat3 m3=mat3(M); vN=m3*(objectNormal/max(vec3(dot(m3[0],m3[0]),dot(m3[1],m3[1]),dot(m3[2],m3[2])),vec3(1e-12)));
 ${k.world || ''}
#ifdef INK
 { vec3 away=vW-uEye; float d=max(dot(away,uFwd),.05); vW+=normalize(vN)*min(uPaint.z*.55*d,.0065+.0011*uPaint.w)+normalize(away)*.012; } // a little bigger than itself and a little further off, so only the edge shows
#endif
 gl_Position=uVP*vec4(vW,1.); vDeep=-(uV*vec4(vW,1.)).z;
 ${k.project || ''}
 if(uSnap.z>0.&&gl_Position.w>1e-3){ vec2 s=uSnap.xy/uSnap.z; gl_Position.xy=floor(gl_Position.xy/gl_Position.w*s+.5)/s*gl_Position.w; }
#ifdef POINTS
 gl_PointSize=uSize*uTall*.5/max(vDeep,.01);
#endif
}`;
const STAGE_PARS = `
#define texture2D texture
#define saturate(x) clamp(x,0.,1.)
in vec3 vW,vN; in vec2 vMapUv,vOwnUv,vUv0,vUv1; in vec4 vColor; in float vDeep;
uniform vec3 uEye,uDiffuse,uGlow,uFwd; uniform float uOpacity,uCutoff,uRough,uMetal,uTime,uBump,uOcc,uEnvPower; uniform vec2 uNormalK,uEnvT; uniform mat4 uV; uniform sampler2D map,normalMap,roughnessMap,metalnessMap,emissiveMap,aoMap,bumpMap; uniform vec4 uFog,uSolidC,uToon,uPaint; uniform vec3 uPaintC; uniform float uFolk; uniform vec2 uFogFar; uniform int uSolid; uniform vec2 uRes;
uniform sampler2DArray uSpec; uniform float uSpecN;
uniform highp sampler2DArrayShadow uLampS; uniform highp sampler2DArray uLampD; uniform int uLampN; uniform vec4 uLampP[8],uLampK[8]; uniform vec4 uLampE[8]; uniform mat4 uLampM[8];
#define PI 3.14159265359
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
${PAINT}
float ggxD(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float ggxV(float nv,float nl,float a){ float a2=a*a; return .5/max(1e-6,nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl)); }
vec3 ggx(vec3 L,vec3 V,vec3 N,vec3 f0,float f90,float r){ float a=r*r; vec3 H=normalize(L+V); float nl=saturate(dot(N,L)),nv=saturate(dot(N,V)),nh=saturate(dot(N,H)),vh=saturate(dot(V,H)); return (f0+(f90-f0)*exp2((-5.55473*vh-6.98316)*vh))*ggxV(nv,nl,a)*ggxD(nh,a); }
vec2 envFit(float nv,float r){ vec4 q=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
vec3 around(vec3 d,float r){ vec2 u=vec2(atan(d.x,-d.z)/(2.*PI)+.5,acos(clamp(d.y,-1.,1.))/PI); float l=sqrt(r)*(uSpecN-1.),f=floor(l); return mix(textureLod(uSpec,vec3(u,f),0.).rgb,textureLod(uSpec,vec3(u,min(f+1.,uSpecN-1.)),0.).rgb,l-f); }
// lamps that throw a moving shadow. uLampP: where it is (w 1) or which way it lies (w 0). uLampK: how much of the picture a metre covers a metre away, how far shadows are pushed off a surface, how much it counts, how wide the lamp is
// uLampE: its colour, and how far its picture reaches. The wider the lamp and the further from what blocks it, the softer the edge, as it is in life
vec3 lampWay(int i,vec3 p){ return uLampP[i].w>.5?normalize(uLampP[i].xyz-p):uLampP[i].xyz; }
float lampShade(int i,vec3 p,vec3 n){ vec4 q=uLampM[i]*vec4(p+n*uLampK[i].y,1.); if(q.w<=0.)return 1.; vec3 c=q.xyz/q.w*.5+.5; vec2 e=min(c.xy,1.-c.xy); float in1=min(e.x,e.y); if(in1<=0.||c.z>=1.||c.z<=0.)return 1.;
 bool sun=uLampP[i].w<.5; float far=uLampE[i].w,near=.12,here=sun?c.z*far:q.w,k=sun?uLampK[i].x:uLampK[i].x/here,wide=uLampK[i].w*(uPaint.x>0.?.1:1.),a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,sum=0.,num=0.;
 float look=sun?wide*2.5:wide*.6; for(int j=0;j<10;j++){ float r=sqrt((float(j)+.5)/10.),t=a+float(j)*2.39996,z=textureLod(uLampD,vec3(c.xy+vec2(cos(t),sin(t))*r*look*k,float(i)),0.).r; if(z<c.z){ sum+=sun?z*far:near*far/(far-z*(far-near)); num+=1.; } }
 if(num<.5)return 1.; float gap=max(here-sum/num,0.),blur=max((sun?wide*gap:wide*.5*gap/max(sum/num,.05))*k,.0011),s=0.; for(int j=0;j<16;j++){ float r=sqrt((float(j)+.5)/16.),t=a+float(j)*2.39996; s+=texture(uLampS,vec4(c.xy+vec2(cos(t),sin(t))*r*blur,float(i),c.z)); } return mix(1.,s/16.,smoothstep(0.,.06,in1)); }
// the way a surface faces once a height in metres is worked into it
vec3 bumped(vec3 n,float h,float k){ vec3 sx=dFdx(vW),sy=dFdy(vW); vec2 dh=vec2(dFdx(h),dFdy(h))*k; vec3 r1=cross(sy,n),r2=cross(n,sx); float dt=dot(sx,r1); vec3 g=sign(dt)*(dh.x*r1+dh.y*r2); return normalize(abs(dt)*n-g); }
`;
const STAGE_FS = (o, k, pass) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;
${o.defs}
${STAGE_PARS}
out vec4 outColour;
${k.pars || ''}
void main(){
 vec4 diffuseColor=vec4(uDiffuse,uOpacity); vec3 Ng=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(Ng,uEye-vW)<0.)Ng=-Ng;
#ifdef POINTS
#define PUV vec2(gl_PointCoord.x,1.-gl_PointCoord.y)
#else
#define PUV vMapUv
#endif
#ifdef USE_MAP
 diffuseColor*=texture(map,PUV,uPaint.x>0.?(uFolk>.5?.4:1.8):0.); // painted pictures leave out the finest marks
#endif
#ifdef ANY_COLOR
 diffuseColor*=vColor;
#endif
${pass === 'depth' || pass === 'geo' || pass === 'ink' ? `
#ifdef USE_ALPHATEST
 if(diffuseColor.a<uCutoff)discard;
#endif
 ${k.cut || ''}
 ${pass === 'geo' ? 'vec3 N=normalize(vN); if(dot(N,uEye-vW)<0.)N=-N; outColour=vec4(mat3(uV)*N*(uFolk>.5&&uPaint.z>0.?.5:1.),vDeep);' : pass === 'ink' ? 'float f=uFog.w>0.?smoothstep(uFogFar.x,uFogFar.y,vDeep):0.; outColour=vec4(mix(uPaintC*uPaintC,uFog.rgb,f),1.);' : 'outColour=vec4(1.);'}
}` : `
 float roughnessFactor=uRough,metalnessFactor=uMetal,face=gl_FrontFacing?1.:-1.;
 ${k.colour || ''}
 ${k.alpha || ''}
 if(uPaint.x>0.||uPaint.y>0.)diffuseColor.rgb=painted(diffuseColor.rgb,uFolk>.5?2.4:1.5,uFolk>.5?0.:.62); // pictures as if painted by hand
#ifdef USE_ALPHATEST
#ifdef USE_A2C
 diffuseColor.a=smoothstep(uCutoff,uCutoff+max(fwidth(diffuseColor.a),1e-4),diffuseColor.a); if(diffuseColor.a<=0.)discard;
#else
 if(diffuseColor.a<uCutoff)discard;
#endif
#endif
#ifdef OPAQUE
 diffuseColor.a=1.;
#endif
#ifdef USE_ROUGHNESSMAP
 roughnessFactor*=texture(roughnessMap,vOwnUv).g;
#endif
#ifdef USE_METALNESSMAP
 metalnessFactor*=texture(metalnessMap,vOwnUv).b;
#endif
 ${k.rough || ''}
 vec3 V=normalize(uEye-vW),N=normalize(vN),geoN; N*=TURN; geoN=N;
#ifdef USE_NORMALMAP
 { vec3 q0=dFdx(vW),q1=dFdy(vW); vec2 s0=dFdx(vOwnUv),s1=dFdy(vOwnUv); vec3 a=cross(q1,N),b=cross(N,q0),T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B)),q=d==0.?0.:inversesqrt(d); vec3 n=texture(normalMap,vOwnUv).xyz*2.-1.; n.xy*=uNormalK*NORMAL_K; N=normalize(T*q*n.x+B*q*n.y+N*n.z); }
#endif
#ifdef USE_BUMPMAP
 { vec3 sx=normalize(dFdx(vW)),sy=normalize(dFdy(vW)); float h=texture(bumpMap,vOwnUv).r; vec2 dh=vec2(texture(bumpMap,vOwnUv+dFdx(vOwnUv)).r-h,texture(bumpMap,vOwnUv+dFdy(vOwnUv)).r-h)*uBump; vec3 r1=cross(sy,N),r2=cross(N,sx); float dt=dot(sx,r1); N=normalize(abs(dt)*N-sign(dt)*(dh.x*r1+dh.y*r2)); }
#endif
 ${k.normal || ''}
 vec3 emit=uGlow;
#ifdef USE_EMISSIVEMAP
 emit*=texture(emissiveMap,vOwnUv).rgb;
#endif
 float occ=1.;
#ifdef USE_AOMAP
 occ=(texture(aoMap,vUv1).r-1.)*uOcc+1.;
#endif
 if(uSolid>0){ vec3 n=normalize(mat3(uV)*N),c=uSolidC.a>.5?min(diffuseColor.rgb,vec3(.9)):uSolidC.rgb; float q=max(dot(n,normalize(vec3(-.45,.75,.6))),0.),f=max(dot(n,normalize(vec3(.8,.1,.35))),0.),r=max(dot(n,normalize(vec3(.1,-.5,-.75))),0.); vec3 L=vec3(1.,.97,.93)*q*.78+vec3(.80,.89,1.)*f*.30+vec3(.55,.6,.7)*r*.3+.17+.08*n.y; if(uSolid==2)L=mix(vec3(.30,.20,.17),vec3(1.05,.95,.88),smoothstep(-.4,1.,dot(n,normalize(vec3(-.4,.7,.6))))); outColour=vec4(c*L,diffuseColor.a); return; }
#ifdef BASIC
 vec3 c=diffuseColor.rgb;
#else
 float metal=saturate(metalnessFactor),rough=clamp(roughnessFactor,.0525,1.); { vec3 d=max(abs(dFdx(geoN)),abs(dFdy(geoN))); rough=min(rough+max(max(d.x,d.y),d.z),1.); }
 vec3 dif=diffuseColor.rgb*(1.-metal),f0=mix(vec3(.04),diffuseColor.rgb,metal),lit=vec3(0.),shine=vec3(0.),E=vec3(.5),radiance; float f90=1.; radiance=around(normalize(mix(reflect(-V,N),N,rough*rough)),rough)*uEnvPower;
 ${k.light || ''}
 lit+=dif*E*occ; { vec2 ab=envFit(saturate(dot(N,V)),rough); shine+=radiance*(f0*ab.x+f90*ab.y)*occ; }
 ${k.finish || ''}
  if(uToon.x>0.&&uPaint.x>0.){
   if(uFolk>.5){ // people: lit or not, with one clean edge between the two, as wide as a pen would leave it
    float S=0.,K=0.,top=0.; for(int i=0;i<uLampN;i++){ float p=lum(uLampE[i].rgb)*uLampK[i].z; if(p<=0.)continue; vec3 l=lampWay(i,vW); S+=p; top=max(top,p); K+=p*smoothstep(.05,.5,dot(N,l))*lampShade(i,vW,N); }
    float x=S>0.?K/S:saturate(N.y*.5+.5),w=max(fwidth(x),.02),t=smoothstep(.42-w,.42+w,x),M=(lum(E)+S*.8)/PI+lum(E)*.25; vec3 hue=lit/max(dif,vec3(1e-3)); hue/=max(lum(hue),1e-4);
    lit=dif*mix(vec3(1.),hue,.4)*M*mix((1.-uToon.z)*.8*uPaintS*marks(1.-t),vec3(1.16,1.12,1.04),t); shine=vec3(step(.35,lum(shine)))*M*.35*t; }
   else { // places: light keeps its shape and loses its fuss. Shadows are crisp and lean to blue
    float a=lum(lit)/max(lum(dif),1e-4),q=.37*uToon.x,z=log2(max(a,1e-5))*q,w=clamp(max(fwidth(z)*1.5,max(.12,uToon.y)),.02,1.),b=exp2((floor(z)+smoothstep(.5-w,.5+w,fract(z))+.05)/q),s=mix(a,b,.42),dark=1.-smoothstep(.10,.55,a); vec3 hue=lit/max(dif,vec3(1e-3))/max(a,1e-4);
    lit=dif*mix(vec3(1.),hue,.7)*pow(s,.86)*1.06*mix(vec3(1.),uPaintS*(1.3-.545*uToon.z),dark*.75)*marks(dark*.85); shine*=smoothstep(.12,.3,lum(shine)); } }
  else if(uToon.x>0.){ float a=lum(lit)/max(lum(dif),1e-4),z=log2(max(a,1e-5))*uToon.x*.36,w=clamp(max(fwidth(z),uToon.y),.02,1.),s=exp2((floor(z)+smoothstep(1.-w,1.,fract(z))+.4)/(uToon.x*.36)); lit=dif*mix(vec3(1.),lit/max(dif,vec3(1e-3))/max(a,1e-4),.75)*s*marks((1.-smoothstep(.10,.55,a))*.85); shine*=smoothstep(.12,.3,lum(shine)); }
 vec3 c=lit+shine+emit;
#endif
 ${k.last || ''}
#ifdef USE_FOG
 { float f=uFog.w>0.?smoothstep(uFogFar.x,uFogFar.y,vDeep):0.; c=mix(c,uFog.rgb,f); }
#endif
 outColour=vec4(min(c,vec3(6e4)),diffuseColor.a);
}`}`;
const STAGE_SKY = [`#version 300 es
out vec2 q; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; q=p; gl_Position=vec4(p,1.,1.); }`, `#version 300 es
precision highp float; precision highp sampler2D; in vec2 q; out vec4 o; uniform mat4 uBackP; uniform mat4 uCamM; uniform sampler2D uSky; uniform vec4 uFlatSky;
void main(){ if(uFlatSky.a>.5){ o=vec4(uFlatSky.rgb,1.); return; } vec4 a=uBackP*vec4(q,1.,1.); vec3 d=normalize(mat3(uCamM)*(a.xyz/a.w)); vec2 u=vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5); o=vec4(textureLod(uSky,u,0.).rgb,1.); }`];
const STAGE_ROUND = [FULL, `#version 300 es
precision highp float; precision highp sampler2DArray; in vec2 vUv; out vec4 o; uniform sampler2DArray uFaces;
void main(){ float p=(vUv.x-.5)*6.2831853,t=vUv.y*3.14159265; vec3 d=vec3(sin(p)*sin(t),cos(t),-cos(p)*sin(t)),a=abs(d); float f; vec2 u; if(a.x>=a.y&&a.x>=a.z){ f=d.x>0.?0.:1.; u=vec2(d.x>0.?d.z:-d.z,d.y)/a.x; } else if(a.y>=a.z){ f=d.y>0.?2.:3.; u=vec2(d.x,d.y>0.?d.z:-d.z)/a.y; } else { f=d.z>0.?4.:5.; u=vec2(d.z>0.?-d.x:d.x,d.y)/a.z; } o=vec4(texture(uFaces,vec3(u*.5+.5,f)).rgb,1.); }`];
const FACES = [[[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]]];

// a box round something, asked of the card: would any of it be seen?
const STAGE_BOX = [`#version 300 es
uniform mat4 uVP; uniform mat4 uM; uniform vec3 uLo; uniform vec3 uHi;
void main(){ int k=gl_VertexID/6,c=gl_VertexID%6; vec2 q=vec2(c==1||c==2||c==4,c==2||c==4||c==5); float s=float(k&1); vec3 p=k<2?vec3(s,q):k<4?vec3(q.x,s,q.y):vec3(q,s); gl_Position=uVP*(uM*vec4(mix(uLo,uHi,p),1.)); }`, `#version 300 es
precision mediump float; out vec4 o; void main(){ o=vec4(1.); }`];
// a lens in the live view: every point spread as wide as the lens makes it, with the path tracer's own sums. What is sharp and nearer is never smeared over what is behind it
PROGRAMS.soft = [FULL, `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D uC; uniform sampler2D uG; uniform vec2 uRes; uniform vec4 uSoft; uniform float uTaps, uClearNear;
float deep(vec2 u){ float d=textureLod(uG,u,0.).w; return d>0.?d:1e5; }
float wide(float d){ return d<uClearNear ? 0. : min(uSoft.x*max(0.,abs(d-uSoft.y)-uSoft.w)/d,uSoft.z); }
void main(){ vec4 c=textureLod(uC,vUv,0.); float d0=deep(vUv),w0=wide(d0),tot=1.,k=uSoft.z*uSoft.z/uTaps,a=0.;
  for(float i=.5;i<uTaps;i+=1.){ float r=sqrt(i*k); a+=2.39996323; vec2 u=vUv+vec2(cos(a),sin(a))*r/uRes; float d=deep(u),w=wide(d); if(d>d0)w=min(w,w0*2.); vec4 q=textureLod(uC,u,0.); c+=mix(c/tot,q,smoothstep(r-.5,r+.5,w)); tot+=1.; }
  o=c/tot; }`];

// one place to draw into that a surface can then wear: a mirror, a screen
class StageTarget { constructor(w = 8, h = 8) { this.width = w; this.height = h; this.texture = { isTexture: true, isTarget: true, target: this }; this.scissor = null; this.on = new Set; } setSize(w, h) { this.width = w; this.height = h; } dispose() { for (const s of this.on) s.letGo(this); this.on.clear(); } }

const FILLING = 31; // where pictures are bound while they are filled, so none that is about to be drawn loses its place
class Stage {
  constructor(engine) { this.e = engine; this.fog = null; this.scene = this.cam = null; this.lamps = []; this.globals = {}; this.around = null; this.heard = new WeakSet; this.sent = 0; this.reset(); }
  // everything on the card, forgotten: when the card has been taken away and given back
  reset() { this.hides = null; this.ask = null; this.geos = new Map; this.pics = new WeakMap; this.progs = new Map; this.poses = new Map; this.wasAt = null; this.samplers = {}; this.names = {}; this.targets = new Map; this.around = null; this.none = null; this.lampT = this.lampF = null; this.tally = { draws: 0, triangles: 0, items: 0 }; }
  get gl() { return this.e.gl; }

  // ---- pictures
  sampler(t, levels) { const { gl } = this, A = this.e.g.aniso, W = w => w === 1000 ? gl.REPEAT : w === 1002 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE, near = t.magFilter === 1003, an = levels > 1 && !near && A ? Math.min(t.anisotropy || 1, this.e.g.finest) : 1, k = [t.wrapS, t.wrapT, near, levels > 1, an].join(); let s = this.samplers[k]; if (!s) { s = this.samplers[k] = gl.createSampler(); gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, W(t.wrapS)); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, W(t.wrapT)); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR); gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : near ? gl.NEAREST : gl.LINEAR); if (an > 1) gl.samplerParameterf(s, A.TEXTURE_MAX_ANISOTROPY_EXT, an); } return s; }
  plain() { const { gl } = this; let s = this.samplers.plain; if (!s) { s = this.samplers.plain = gl.createSampler(); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(s, k, gl.NEAREST); gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.NONE); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(s, k, gl.CLAMP_TO_EDGE); } return s; } // a depth picture read as plain numbers
  kindOf(t) { return (t.colorSpace === 'srgb' ? 's' : '') + (t.flipY && !(t.source?.data?.depth > 1) ? 'f' : '') + (t.generateMipmaps === false ? 'n' : ''); } // one source may be on the card in several ways
  picture(t) {
    const { gl } = this, g = this.e.g; if (t.isTarget) { const q = this.targets.get(t.target); return q ? { tex: q.tex, s: this.sampler({ wrapS: 1001, wrapT: 1001 }, 1), kind: gl.TEXTURE_2D } : null; }
    if (t.isDepth || t.raw) return { tex: t.tex, s: t.s || null, kind: t.kind }; const src = t.source, im = src && src.data; let by = this.pics.get(src); if (!by) { by = {}; this.pics.set(src, by); } const vol = im && im.depth > 1, flip = t.flipY && !vol, k = this.kindOf(t); let q = by[k];
    if (!q || q.v < t.version) {
      const w = im ? im.videoWidth || im.naturalWidth || im.width : 0, h = im ? im.videoHeight || im.naturalHeight || im.height : 0; if (!w || !h || !t.version || im.complete === false) return q || null; const kind = vol ? gl.TEXTURE_3D : gl.TEXTURE_2D, levels = vol || t.generateMipmaps === false || t.minFilter === 1003 ? 1 : Math.floor(Math.log2(Math.max(w, h))) + 1, ifmt = t.colorSpace === 'srgb' ? gl.SRGB8_ALPHA8 : gl.RGBA8; gl.activeTexture(gl.TEXTURE0 + FILLING);
      if (!q || q.w !== w || q.h !== h || q.levels !== levels) { if (q) g.free(q.tex); const tex = g.hold('Texture', gl.createTexture(), w * h * (vol ? im.depth : 1) * 4 * (levels > 1 ? 4 / 3 : 1)); gl.bindTexture(kind, tex); if (vol) gl.texStorage3D(kind, 1, ifmt, w, h, im.depth); else gl.texStorage2D(kind, levels, ifmt, w, h); for (const c of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(kind, c, gl.LINEAR); for (const c of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) if (vol || c !== gl.TEXTURE_WRAP_R) gl.texParameteri(kind, c, gl.CLAMP_TO_EDGE); q = by[k] = { tex, w, h, levels, kind }; }
      gl.bindTexture(kind, q.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); if (vol) gl.texSubImage3D(kind, 0, 0, 0, 0, w, h, im.depth, gl.RGBA, gl.UNSIGNED_BYTE, im.data); else if (im.data && !im.close && !im.getContext) gl.texSubImage2D(kind, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, im.data); else gl.texSubImage2D(kind, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); if (levels > 1) gl.generateMipmap(kind); q.v = t.version; if (!this.heard.has(t)) { this.heard.add(t); t.addEventListener?.('dispose', () => { const B = this.pics.get(t.source), i = this.kindOf(t); if (B?.[i]) { this.e.g.free(B[i].tex); delete B[i]; } }); } t.onUpdate?.(t);
    } return { tex: q.tex, s: vol ? null : this.sampler(t, q.levels), kind: q.kind };
  }

  // ---- shapes
  typeOf(a) { const { gl } = this; return a instanceof Float32Array ? gl.FLOAT : a instanceof Uint16Array ? gl.UNSIGNED_SHORT : a instanceof Int16Array ? gl.SHORT : a instanceof Uint32Array ? gl.UNSIGNED_INT : a instanceof Int8Array ? gl.BYTE : a instanceof Int32Array ? gl.INT : gl.UNSIGNED_BYTE; }
  buffer(a, kind) { // a list of numbers, sent when it is new or has changed
    const { gl } = this, d = a.data?.array ? a.data : a, had = this.geos.get(d); if (had && had.v === (d.version | 0)) return had; const g = this.e.g, u = d.array; if (!u.length && had) return had; let q = had; gl.bindVertexArray(null);
    if (!q || q.bytes < u.byteLength) { if (q) g.free(q.b); const now = q || {}; now.b = g.hold('Buffer', gl.createBuffer(), u.byteLength); now.bytes = u.byteLength; now.type = this.typeOf(u); now.n = ++this.sent; /* never the same twice, so whoever used the old one sees that it has gone */ now.count = a.count; q = now; this.geos.set(d, q); gl.bindBuffer(kind, q.b); gl.bufferData(kind, u, d.usage === 35048 ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); }
    else { gl.bindBuffer(kind, q.b); const r = d.updateRanges; if (r && r.length) { for (const x of r) gl.bufferSubData(kind, x.start * u.BYTES_PER_ELEMENT, u, x.start, x.count); d.updateRanges.length = 0; } else gl.bufferSubData(kind, 0, u); q.count = a.count; }
    q.v = d.version | 0; const up = d.onUploadCallback; if (up) up.call(d); return q;
  }
  place(name) { const i = PLACES.indexOf(name); return i < 0 ? this.names[name] : i; } // nothing for a list that no surface reads
  // a place for each list of a game's own that a program reads. There are four, so two lists that are never read together may share one
  seat(own) {
    if (own.length > 4) throw new FuseError('unsupported', `A surface can read four lists of its own, not ${own.length}: ${own.join(', ')}.`); for (const n of own) if (this.names[n] == null) { const taken = Object.values(this.names), beside = own.map(x => this.names[x]); this.names[n] = [12, 13, 14, 15].find(i => !taken.includes(i)) ?? [12, 13, 14, 15].find(i => !beside.includes(i)); }
    if (new Set(own.map(n => this.names[n])).size < own.length) throw new FuseError('unsupported', `${own.join(', ')} cannot be read together: a stage has four places for lists of a game's own, and two of these were given one place by surfaces made before.`);
  }
  shape(o, G = o.geometry) { // the corners of a thing, plugged in
    const { gl } = this, A = G.attributes; let key = '', S = this.shapes ||= new WeakMap, h = o.isInstancedMesh && G === o.geometry ? o : G, q = S.get(h); if (!q || q.of !== this.progs) { q = { of: this.progs, vao: null, key: '' }; S.set(h, q); const drop = all => { for (const a of all) { const d = a && (a.data?.array ? a.data : a), b = d && this.geos.get(d); if (b) { this.e.g.free(b.b); this.geos.delete(d); } } }; h.addEventListener?.('dispose', () => { const x = S.get(h); if (x?.wire) this.e.g.free(x.wire.b); if (x?.vao) { gl.deleteVertexArray(x.vao); S.delete(h); } if (h !== G) drop([h.instanceMatrix, h.instanceColor]); }); G.addEventListener?.('dispose', () => { drop([G.index, ...Object.values(G.attributes)]); const x = this.shifts?.get(G); if (x) { this.e.g.free(x.tex); this.shifts.delete(G); } }); }
    const L = q.list ||= []; L.length = 0; for (const n in A) { if (this.place(n) == null) continue; const a = A[n], b = this.buffer(a, gl.ARRAY_BUFFER); L.push([n, a, b]); key += n + ':' + b.n + ','; } if (o.isInstancedMesh) { const b = this.buffer(o.instanceMatrix, gl.ARRAY_BUFFER); L.push(['instanceMatrix', o.instanceMatrix, b]); key += 'M' + b.n; if (o.instanceColor) { const c = this.buffer(o.instanceColor, gl.ARRAY_BUFFER); L.push(['instanceColor', o.instanceColor, c]); key += 'C' + c.n; } } const I = G.index && this.buffer(G.index, gl.ELEMENT_ARRAY_BUFFER); if (I) key += 'I' + I.n;
    if (q.key !== key || q.geo !== G) { if (q.vao) gl.deleteVertexArray(q.vao); q.vao = gl.createVertexArray(); q.key = key; q.geo = G; gl.bindVertexArray(q.vao); const seats = {}; for (const [n, a, b] of L) { const at = this.place(n); if (at in seats) throw new FuseError('unsupported', `One shape has both ${seats[at]} and ${n}, and a stage has four places for lists of a game's own. Take off the one its surface does not read.`); seats[at] = n; const size = a.itemSize, st = a.data?.array ? a.data.stride * a.data.array.BYTES_PER_ELEMENT : 0, off = a.data?.array ? a.offset * a.data.array.BYTES_PER_ELEMENT : 0; gl.bindBuffer(gl.ARRAY_BUFFER, b.b); if (n === 'instanceMatrix') for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(at + k); gl.vertexAttribPointer(at + k, 4, gl.FLOAT, false, 64, k * 16); gl.vertexAttribDivisor(at + k, 1); } else { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, b.type, !!a.normalized, st, off); if (n === 'instanceColor') gl.vertexAttribDivisor(at, 1); } } if (I) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, I.b); gl.bindVertexArray(null);
      const now = [...L.map(x => x[1]), I && G.index].filter(Boolean).map(a => a.data?.array ? a.data : a); for (const d of q.had || []) if (!now.includes(d)) { const b = this.geos.get(d); if (b) { this.e.g.free(b.b); this.geos.delete(d); } } q.had = now; } // a list that was swapped for another is given back
    q.index = I; q.total = I ? I.count : A.position.count; return q;
  }
  wires(o, q) { // each side of each triangle once, for Wireframe
    const { gl } = this, G = o.geometry; if (q.wire && q.wireKey === q.key) return q.wire; const I = G.index?.array, n = I ? I.length : G.attributes.position.count, seen = new Set, out = []; if (I && !I.length) return null; for (let i = 0; i + 2 < n; i += 3) { const t = I ? [I[i], I[i + 1], I[i + 2]] : [i, i + 1, i + 2]; for (let k = 0; k < 3; k++) { const a = Math.min(t[k], t[(k + 1) % 3]), b = Math.max(t[k], t[(k + 1) % 3]), key = a * 67108864 + b; if (!seen.has(key)) { seen.add(key); out.push(a, b); } } } gl.bindVertexArray(null); if (q.wire) this.e.g.free(q.wire.b); const b = this.e.g.hold('Buffer', gl.createBuffer(), out.length * 4); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(out), gl.STATIC_DRAW); q.wireKey = q.key; return q.wire = { b, n: out.length };
  }
  bones(o) { // where every joint is, once a frame for each skeleton
    const { gl } = this, S = o.skeleton; let q = this.poses.get(S); const n = S.bones.length; if (!q) { gl.activeTexture(gl.TEXTURE0 + FILLING); q = { d: new Float32Array(n * 16), tex: this.e.g.tex2(n * 4, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, null), at: -1 }; this.poses.set(S, q); }
    if (q.at !== this.frame) { q.at = this.frame; for (let i = 0; i < n; i++) mulInto(q.d, i * 16, S.bones[i].matrixWorld.elements, S.boneInverses[i].elements); gl.activeTexture(gl.TEXTURE0 + FILLING); gl.bindTexture(gl.TEXTURE_2D, q.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n * 4, 1, gl.RGBA, gl.FLOAT, q.d); } return q.tex;
  }
  morphs(G) { const { gl } = this, S = this.shifts ||= new WeakMap; let q = S.get(G); if (q && q.of === this.progs) return q.tex; const P = G.morphAttributes.position, N = G.morphAttributes.normal, n = G.attributes.position.count, T = P.length, H = Math.ceil(n * T * 2 / 1024), d = new Float32Array(H * 4096), rel = G.morphTargetsRelative !== false; for (let t = 0; t < T; t++) for (const [s, L, base] of [[0, P, G.attributes.position], [1, N, G.attributes.normal]]) if (L?.[t]) for (let i = 0; i < n; i++) { const o = ((t * 2 + s) * n + i) * 4; d[o] = L[t].getX(i) - (rel ? 0 : base.getX(i)); d[o + 1] = L[t].getY(i) - (rel ? 0 : base.getY(i)); d[o + 2] = L[t].getZ(i) - (rel ? 0 : base.getZ(i)); } gl.activeTexture(gl.TEXTURE0 + FILLING); q = { of: this.progs, tex: this.e.g.tex2(1024, H, gl.RGBA32F, gl.RGBA, gl.FLOAT, d) }; S.set(G, q); return q.tex; }

  // ---- programs
  keyOf(o, m, pass) {
    const G = o.geometry, k = m.look, a = pass === 'shade'; let d = pass === 'ink' ? '#define INK\n' : '';
    if (m.map) d += '#define USE_MAP\n'; if (m.vertexColors && G.attributes.color) d += '#define USE_COLOR\n'; if (o.instanceColor) d += '#define USE_ICOLOR\n'; if (m.vertexColors || o.instanceColor) d += '#define ANY_COLOR\n'; if (m.alphaTest > 0) d += '#define USE_ALPHATEST\n'; d += `#define MAP_UV ${m.map?.channel ? 'uv1' : 'uv'}\n`;
    if (o.isSkinnedMesh) d += '#define USE_SKINNING\n'; if (o.isInstancedMesh) d += '#define USE_INSTANCING\n'; if (o.isPoints) d += '#define POINTS\n'; const T = G.morphAttributes?.position?.length; if (T && o.morphTargetInfluences) d += `#define MORPH ${T}\n`;
    if (a) { d += `#define NORMAL_K ${k?.normalK || '1.'}\n#define TURN ${m.side === 2 ? 'face' : m.side === 1 ? '-1.' : '1.'}\n`; if (!m.isMeshStandardMaterial) d += '#define BASIC\n'; else for (const n of ['roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap', 'aoMap', 'bumpMap']) if (m[n]) d += `#define USE_${n.toUpperCase()}\n`; if (m.alphaToCoverage) d += '#define USE_A2C\n'; else if (!m.transparent) d += '#define OPAQUE\n'; if (m.fog !== false) d += '#define USE_FOG\n'; }
    return pass + (k ? k.key : '') + d; // look.key names the lines a game has added
  }
  program(o, m, pass, wait = true) {
    const own = m.progs ||= {}, tag = pass + (o.isSkinnedMesh ? 's' : '') + (o.isInstancedMesh ? 'i' : '') + (o.instanceColor ? 'c' : '') + (o.morphTargetInfluences ? 'm' + (o.geometry.morphAttributes?.position?.length | 0) : '') + (m.vertexColors && o.geometry.attributes.color ? 'v' : '') + (o.isPoints ? 'p' : ''), was = own[tag]; if (was && was.of === this.progs && was.v === m.version && was.t === m.transparent && was.a === m.alphaTest > 0 && was.mp === m.map && was.k === (m.look && m.look.key)) return was.p;
    const key = this.keyOf(o, m, pass); let p = this.progs.get(key); if (!p) { const defs = key.slice(key.indexOf('#define')), k = m.look || {}; const vs = STAGE_VS({ defs }, k), fs = STAGE_FS({ defs }, k, pass), src = vs + fs; /* two surfaces that come to the same lines share one program */ const same = this.progs.same ||= new Map; p = same.get(src); if (!p) { p = this.build(vs, fs); p.key = key; same.set(src, p); } this.progs.set(key, p); } own[tag] = { p, of: this.progs, v: m.version, t: m.transparent, a: m.alphaTest > 0, mp: m.map, k: m.look && m.look.key }; void wait; return p;
  }
  build(vs, fs) { const { gl } = this, p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; }); PLACES.forEach((n, i) => n && gl.bindAttribLocation(p, i, n)); const own = [...vs.matchAll(/\bin\s+(?:(?:high|medium|low)p\s+)?(?:vec[234]|float)\s+([\w,\s]+);/g)].flatMap(m => m[1].split(',').map(n => n.trim())).filter(n => !PLACES.includes(n)); this.seat(own); for (const n of own) gl.bindAttribLocation(p, this.place(n), n); gl.linkProgram(p); return { p, sh, fs, u: null }; }
  done(q) { const x = this.e.g.par; return !!q.u || (x ? !!this.gl.getProgramParameter(q.p, x.COMPLETION_STATUS_KHR) : true); }
  use(q) {
    const { gl } = this; if (!q.u) { if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) { if (gl.isContextLost()) throw new FuseError('context-lost', 'The graphics card stopped responding.'); const log = q.sh.map(h => gl.getShaderInfoLog(h)).join('\n') + (gl.getProgramInfoLog(q.p) || ''), at = /0:(\d+)/.exec(log); throw new FuseError('unsupported', `A stage surface (${(q.key || '').slice(0, 60)}) did not compile: ${log.slice(0, 1200)}${at ? '\n> ' + q.fs.split('\n').slice(Math.max(0, at[1] - 2), +at[1] + 1).join('\n> ').slice(0, 900) : ''}`); } q.sh.forEach(h => gl.deleteShader(h)); q.u = []; let unit = 0; gl.useProgram(q.p); const S = { [gl.SAMPLER_2D]: gl.TEXTURE_2D, [gl.SAMPLER_3D]: gl.TEXTURE_3D, [gl.SAMPLER_2D_ARRAY]: gl.TEXTURE_2D_ARRAY, [gl.SAMPLER_2D_SHADOW]: gl.TEXTURE_2D, [gl.SAMPLER_2D_ARRAY_SHADOW]: gl.TEXTURE_2D_ARRAY };
      for (let i = 0, n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(q.p, i), l = gl.getUniformLocation(q.p, a.name), u = { name: a.name.replace('[0]', ''), l, t: a.type, n: a.size, unit: -1, kind: S[a.type] }; if (u.kind) { u.unit = unit++; gl.uniform1i(l, u.unit); } q.u.push(u); q.u[u.name] = u; } }
    else gl.useProgram(q.p); return q;
  }
  blank(u) { const { gl } = this, g = this.e.g; if (u.t === gl.SAMPLER_2D_SHADOW) { if (!this.none) { const t = this.none = this.depthPic(1), to = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), mask = gl.getParameter(gl.DEPTH_WRITEMASK); gl.depthMask(true); gl.bindTexture(gl.TEXTURE_2D, t); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.deleteFramebuffer(f); gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.depthMask(mask); } return this.none; } return u.kind === gl.TEXTURE_3D ? g.none3 : u.t === gl.SAMPLER_2D_ARRAY_SHADOW ? g.noneS : u.kind === gl.TEXTURE_2D_ARRAY ? g.noneA : g.none; }
  put(u, v) {
    const { gl } = this; if (u.unit >= 0) { const p = v && (v.isTexture || v.raw || v.isDepth) ? this.picture(v) : null; const tex = p?.tex || this.blank(u); gl.activeTexture(gl.TEXTURE0 + u.unit); if (this.bound[u.unit] !== tex) { gl.bindTexture(u.kind, tex); this.bound[u.unit] = tex; } const s = p?.s || null; if (this.sam[u.unit] !== s) { gl.bindSampler(u.unit, s); this.sam[u.unit] = s; } return; }
    if (v == null) return; const F = v.elements || v; switch (u.t) {
      case gl.FLOAT: if (u.n > 1) gl.uniform1fv(u.l, v); else if (u.was !== v) { gl.uniform1f(u.l, v); u.was = v; } break; case gl.INT: case gl.BOOL: if (u.was !== v) { gl.uniform1i(u.l, v); u.was = v; } break;
      case gl.FLOAT_VEC2: if (v.x !== undefined) gl.uniform2f(u.l, v.x, v.y); else gl.uniform2fv(u.l, this.list(v, 2)); break; case gl.FLOAT_VEC3: if (v.x !== undefined) gl.uniform3f(u.l, v.x, v.y, v.z); else if (v.r !== undefined) gl.uniform3f(u.l, v.r, v.g, v.b); else gl.uniform3fv(u.l, this.list(v, 3)); break; case gl.FLOAT_VEC4: if (v.x !== undefined) gl.uniform4f(u.l, v.x, v.y, v.z, v.w); else gl.uniform4fv(u.l, this.list(v, 4)); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.l, false, F); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.l, false, F); break; }
  }
  list(v, n) { if (typeof v[0] === 'number') return v; const o = v.flat32 ||= new Float32Array(v.length * n); v.forEach((q, i) => { o[i * n] = q.x; o[i * n + 1] = q.y; if (n > 2) o[i * n + 2] = q.z; if (n > 3) o[i * n + 3] = q.w; }); return o; }

  // ---- what is there to draw
  // eye: { VP }. out: lists of [thing, material, first, count, distance]
  collect(root, eye, want) {
    const solid = [], clear = [], see = edgesOf(eye.VP), lo = [0, 0, 0], hi = [0, 0, 0], VP = eye.VP; const walk = o => {
      if (!o.visible) return; const m = o.material; if (m && o.geometry && (o.isMesh || o.isPoints || o.isLine) && !(want && !want(o)) && o.count !== 0) { const G = o.geometry; let ok = true; if (o.frustumCulled !== false && !o.isSkinnedMesh) { if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); } else if (!G.boundingSphere) G.computeBoundingSphere(); const s = o.isInstancedMesh ? o.boundingSphere : G.boundingSphere, e = o.matrixWorld.elements, c = s.center, x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14], r = s.radius * Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])); lo[0] = x - r; hi[0] = x + r; lo[1] = y - r; hi[1] = y + r; lo[2] = z - r; hi[2] = z + r; ok = see(lo, hi); }
        if (ok) { const e = o.matrixWorld.elements, d = VP[3] * e[12] + VP[7] * e[13] + VP[11] * e[14] + VP[15], put = (mt, a, n) => { if (mt && mt.visible !== false) (mt.transparent ? clear : solid).push({ o, m: mt, a, n, d }); }; if (Array.isArray(m)) for (const q of G.groups) put(m[q.materialIndex || 0], q.start, q.count); else put(m, 0, -1); } }
      for (const c of o.children) walk(c); }; walk(root); const turn = (a, b) => (a.o.renderOrder || 0) - (b.o.renderOrder || 0); solid.sort((a, b) => turn(a, b) || (a.m.id || 0) - (b.m.id || 0) || a.d - b.d); clear.sort((a, b) => turn(a, b) || b.d - a.d); return { solid, clear };
  }
  begin() { this.bound = []; this.sam = []; }
  end() { const { gl } = this; for (let i = 0; i < this.sam.length; i++) if (this.sam[i]) gl.bindSampler(i, null); this.sam = []; this.bound = []; gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.DEPTH_TEST); gl.frontFace(gl.CCW); gl.activeTexture(gl.TEXTURE0); }
  // draw a list. pass: shade, geo or depth. all: what every surface is told
  run(list, pass, all, wire) {
    const { gl, tally } = this; let q = null, mat = null, side = -1, ccw = true, a2c = false, off = false, dw = true, dt = true, mix = 0;
    for (const { o, m } of list) this.program(o, m, pass === 'first' ? 'depth' : pass); // start whatever is new all together. One at a time, each would hold the page up until it was built
    for (const { o, m, a, n } of list) {
      const p = this.program(o, m, pass === 'first' ? 'depth' : pass); if (p !== q) { this.use(p); q = p; mat = null; const again = p.told === all; p.told = all; for (const u of p.u) { if (again && u.unit < 0) continue; const v = all[u.name]; if (v !== undefined) this.put(u, v); } } // numbers this program already holds are not sent twice
      const U = p.u, S = pass === 'depth' && n < 0 && !o.isInstancedMesh && (!o.morphTargetInfluences || o.geometry.light?.attributes.position.count === o.geometry.attributes.position.count) && o.geometry.light ? this.shape(o, o.geometry.light) : this.shape(o); // geometry.light: a lighter copy, for shadows only
       if (m !== mat) {
        mat = m; if (U.uDiffuse) this.put(U.uDiffuse, m.color); if (U.uOpacity) this.put(U.uOpacity, m.opacity); if (U.uCutoff) this.put(U.uCutoff, m.alphaTest); if (U.uRough) this.put(U.uRough, m.roughness ?? 1); if (U.uMetal) this.put(U.uMetal, m.metalness ?? 0); if (U.uGlow) { const c = m.emissive, k = c ? m.emissiveIntensity ?? 1 : 0; gl.uniform3f(U.uGlow.l, k && c.r * k, k && c.g * k, k && c.b * k); } if (U.uNormalK) this.put(U.uNormalK, m.normalScale || [1, 1]); if (U.uBump) this.put(U.uBump, m.bumpScale ?? 1); if (U.uOcc) this.put(U.uOcc, m.aoMapIntensity ?? 1); if (U.uEnvPower) this.put(U.uEnvPower, m.envMapIntensity ?? 1); if (U.uSize) this.put(U.uSize, m.size);
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap']) if (U[k]) this.put(U[k], m[k]); if (U.uMapT) this.put(U.uMapT, lie(m.map)); if (U.uOwnT) this.put(U.uOwnT, lie(m.normalMap || m.roughnessMap || m.emissiveMap || m.bumpMap || m.metalnessMap)); const own = m.look && m.look.uniforms; if (own) for (const k in own) if (U[k]) { this.put(U[k], own[k].value); if (k in all) p.told = null; }
        const cut = pass === 'shade' && !!m.alphaToCoverage; if (cut !== a2c) { a2c = cut; cut ? gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE) : gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); } const po = !!m.polygonOffset || pass === 'depth' || pass === 'first'; if (po !== off) { off = po; po ? gl.enable(gl.POLYGON_OFFSET_FILL) : gl.disable(gl.POLYGON_OFFSET_FILL); } if (pass === 'depth' || pass === 'first') gl.polygonOffset(1.5, 2); else if (po) gl.polygonOffset(m.polygonOffsetFactor || 0, m.polygonOffsetUnits || 0);
        const w = m.depthWrite !== false || pass !== 'shade'; if (w !== dw) { dw = w; gl.depthMask(w); } const t = m.depthTest !== false; if (t !== dt) { dt = t; t ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST); } const b = pass === 'shade' && m.transparent ? m.blending === 2 ? 2 : 1 : 0; if (b !== mix) { mix = b; if (!b) gl.disable(gl.BLEND); else { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFuncSeparate(gl.SRC_ALPHA, b === 2 ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } }
      }
      const e = o.matrixWorld.elements, flip = e[0] * (e[5] * e[10] - e[9] * e[6]) - e[4] * (e[1] * e[10] - e[9] * e[2]) + e[8] * (e[1] * e[6] - e[5] * e[2]) < 0, sd = pass === 'depth' ? 2 : pass === 'ink' ? 1 : m.side; if (U.uFolk) gl.uniform1f(U.uFolk.l, isFolk(o) ? 1 : 0); if (sd !== side) { side = sd; if (sd === 2) gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(sd === 1 ? gl.FRONT : gl.BACK); } } if (flip === ccw) { ccw = !flip; gl.frontFace(flip ? gl.CW : gl.CCW); }
      if (U.modelMatrix) gl.uniformMatrix4fv(U.modelMatrix.l, false, e); if (o.isSkinnedMesh) { if (U.uBones) this.put(U.uBones, { raw: 1, tex: this.bones(o), kind: gl.TEXTURE_2D }); if (U.uBind) gl.uniformMatrix4fv(U.uBind.l, false, o.bindMatrix.elements); if (U.uBindInv) gl.uniformMatrix4fv(U.uBindInv.l, false, M.inv(o.bindMode === 'attached' ? e : o.bindMatrix.elements)); }
      if (U.uMorph) { this.put(U.uMorph, { raw: 1, tex: this.morphs(o.geometry), kind: gl.TEXTURE_2D }); gl.uniform1i(U.uMorphN.l, o.geometry.attributes.position.count); gl.uniform1fv(U.uMorphK.l, o.morphTargetInfluences); }
      gl.bindVertexArray(S.vao); let from = a, count = n < 0 ? S.total : Math.min(n, S.total - a); const dr = S.geo.drawRange; if (dr) { const end = Math.min(from + count, dr.start + dr.count); from = Math.max(from, dr.start); count = end - from; } if (count <= 0) continue; const copies = o.isInstancedMesh ? o.count : 0; tally.draws++; tally.triangles += count / 3 * Math.max(1, copies);
      if (wire && o.isMesh) { const w = this.wires(o, S); if (!w) continue; gl.bindVertexArray(S.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, w.b); if (copies) gl.drawElementsInstanced(gl.LINES, w.n, gl.UNSIGNED_INT, 0, copies); else gl.drawElements(gl.LINES, w.n, gl.UNSIGNED_INT, 0); if (S.index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, S.index.b); continue; }
      const kind = o.isPoints ? gl.POINTS : o.isLine ? gl.LINES : gl.TRIANGLES; if (S.index) { const t = S.index.type, sz = t === gl.UNSIGNED_INT ? 4 : t === gl.UNSIGNED_SHORT ? 2 : 1; if (copies) gl.drawElementsInstanced(kind, count, t, from * sz, copies); else gl.drawElements(kind, count, t, from * sz); } else if (copies) gl.drawArraysInstanced(kind, from, count, copies); else gl.drawArrays(kind, from, count);
    }
    if (side !== 2) gl.disable(gl.CULL_FACE); if (!ccw) gl.frontFace(gl.CCW); if (a2c) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); if (off) gl.disable(gl.POLYGON_OFFSET_FILL); if (!dw) gl.depthMask(true); if (!dt) gl.enable(gl.DEPTH_TEST); if (mix) gl.disable(gl.BLEND);
  }
  eye(cam) { const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements, W = cam.matrixWorld.elements; return { V, P, W, VP: M.mul(P, V), at: [W[12], W[13], W[14]], fwd: [-W[8], -W[9], -W[10]] }; }
  told(eye, w, h, more) { // what every surface is told about this view
    const L = this.lamps, f = this.scene.fog, A = this.around, n = L.length, q = this.lampU ||= { P: new Float32Array(32), K: new Float32Array(32), E: new Float32Array(32), M: new Float32Array(128) }; L.forEach((l, i) => { q.P.set(l.at, i * 4); q.P[i * 4 + 3] = l.sun ? 0 : 1; q.K.set([l.span || 1, l.push || 0, l.power ?? 1, l.wide ?? (l.sun ? .03 : .3)], i * 4); q.E.set(l.colour, i * 4); q.E[i * 4 + 3] = l.reach || 1; if (l.VP) q.M.set(l.VP, i * 16); });
    return { uVP: eye.VP, uV: eye.V, uEye: eye.at, uFwd: eye.fwd, uRes: [w, h], uTall: h, uFog: f ? [f.color.r, f.color.g, f.color.b, 1] : [0, 0, 0, 0], uFogFar: f ? [f.near, f.far] : [0, 1], uSpec: A ? { raw: 1, tex: A.spec, kind: this.gl.TEXTURE_2D_ARRAY } : null, uSpecN: A ? 7 : 1, uLampS: this.lampT ? { raw: 1, tex: this.lampT, kind: this.gl.TEXTURE_2D_ARRAY } : null, uLampD: this.lampT ? { raw: 1, tex: this.lampT, kind: this.gl.TEXTURE_2D_ARRAY, s: this.plain() } : null, uLampN: n, uLampP: q.P, uLampK: q.K, uLampE: q.E, uLampM: q.M, uSnap: [0, 0, 0, 0], uToon: [0, 0, 0, 0], uSolid: 0, uSolidC: [.75, .75, .77, 1], uPaint: [0, 0, 0, 0], uPaintC: [0, 0, 0], uMark: [0, 0, 1, 0], uPaintS: [1, 1, 1], ...this.globals, ...more };
  }
  sky(eye) { const { gl } = this, b = this.scene.background; if (!b) return; const p = this.skyP ||= {}; if (p.of !== this.progs) { p.q = this.build(...STAGE_SKY); p.of = this.progs; } this.use(p.q); const pic = b.isTexture; this.put(p.q.u.uFlatSky, pic ? [0, 0, 0, 0] : [b.r, b.g, b.b, 1]); this.put(p.q.u.uBackP, M.inv(eye.P)); this.put(p.q.u.uCamM, eye.W); this.put(p.q.u.uSky, pic ? b : null); gl.bindVertexArray(this.e.g.vao); gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }

  // ---- things hidden behind other things. Each has a box; once the solid things are drawn the card says whether any of the box would show. A hidden thing is left out until it would.
  // set stage.cull = false to draw everything
  bounds(o) { const G = o.geometry; if (o.isInstancedMesh) { const s = o.boundingSphere, c = s.center, r = s.radius; return [[c.x - r, c.y - r, c.z - r], [c.x + r, c.y + r, c.z + r]]; } if (!G.boundingBox) G.computeBoundingBox(); const { min: a, max: b } = G.boundingBox; return [[a.x, a.y, a.z], [b.x, b.y, b.z]]; }
  unseen(lists) { // leave out what was hidden when last asked
    const H = this.hides ||= new WeakMap, t = this.turn = (this.turn | 0) + 1, { gl } = this; this.ask = []; if (this.cull === false || this.e.mode === 'wireframe') return lists; const could = new Map, A = this.main, B = this.wasAt, cut = !!B && (Math.hypot(A.at[0] - B.at[0], A.at[1] - B.at[1], A.at[2] - B.at[2]) > 2 || V3dot(A.fwd, B.fwd) < .7); this.wasAt = { at: [...A.at], fwd: [...A.fwd] }; /* cut: the eye has jumped, so what was hidden from the last place says nothing about this one */ const pick = x => { const o = x.o; let s = could.get(o); if (s === undefined) { s = null; if (o.isMesh && !o.isSkinnedMesh && !o.morphTargetInfluences && o.frustumCulled !== false && o.userData?.cull !== false && [].concat(o.material).every(m => !m || m.depthTest !== false)) { s = H.get(o); if (!s) H.set(o, s = { hid: false, at: -9, q: null, wait: false, n: (this.many = (this.many | 0) + 1) % 8 });
      if (s.at < t - 2) { s.hid = false; s.old = true; } else if (cut) { s.hid = false; s.old ||= s.wait; } s.at = t; if (s.wait && gl.getQueryParameter(s.q, gl.QUERY_RESULT_AVAILABLE)) { s.wait = false; const seen = gl.getQueryParameter(s.q, gl.QUERY_RESULT); if (!s.old) s.hid = !seen; s.old = false; } if (!s.wait && (s.hid || (t + s.n) % 8 === 0)) this.ask.push([o, s]); } could.set(o, s); } if (s?.hid) { this.tally.hidden = (this.tally.hidden | 0) + 1; return false; } return true; };
    return { solid: lists.solid.filter(pick), clear: lists.clear.filter(pick) };
  }
  askSeen(eye) {
    const { gl } = this, L = this.ask; if (!L?.length) return; this.ask = null; const p = this.boxP ||= {}; if (p.of !== this.progs) { p.q = this.build(...STAGE_BOX); p.of = this.progs; } this.use(p.q); const U = p.q.u; this.put(U.uVP, eye.VP); gl.bindVertexArray(this.e.g.vao); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.colorMask(false, false, false, false);
    for (const [o, s] of L) { const [lo, hi] = this.bounds(o), e = o.matrixWorld.elements; let inside = true; for (let k = 0; k < 3; k++) { const z = Math.hypot(e[k * 4], e[k * 4 + 1], e[k * 4 + 2]) || 1, m = .25 / z; lo[k] -= m; hi[k] += m; } for (let r = 0; r < 3; r++) { let c = e[12 + r], w = .5; for (let k = 0; k < 3; k++) { c += e[k * 4 + r] * (lo[k] + hi[k]) / 2; w += Math.abs(e[k * 4 + r]) * (hi[k] - lo[k]) / 2; } if (Math.abs(eye.at[r] - c) > w) inside = false; } if (inside) { s.hid = false; continue; }
      s.q ||= gl.createQuery(); gl.uniformMatrix4fv(U.uM.l, false, e); gl.uniform3fv(U.uLo.l, lo); gl.uniform3fv(U.uHi.l, hi); gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, s.q); gl.drawArrays(gl.TRIANGLES, 0, 36); gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); s.wait = true; }
    gl.colorMask(true, true, true, true); gl.depthMask(true);
  }
  // the lens. stage.lens = { aperture (its radius in metres), focus (metres), most (the widest blur in dots of the picture), taps }
  soften(F, cam, w, h, from = F.col) {
    const { gl } = this, g = this.e.g, L = this.lens; if (!(L?.aperture > 0) || cam.flat || (L.preview === true && !(Number.isFinite(L.focus) && L.focus > 0 && Number.isFinite(L.aperture)))) return from; if (!F.softT) { F.softT = g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR); F.soft = g.fbo([F.softT]); }
    const q = g.use('soft'), [ap, focus] = L.preview === true ? [L.aperture, L.focus] : cam.dof; g.flat(F.soft, w, h); g.set(q, { uC: from, uG: F.geoT, uRes: [w, h], uSoft: [ap / focus * h / (2 * cam.hh), focus, L.most || h / 60, Math.max(0, L.band || 0)], uClearNear: Math.max(0, L.clearNear || 0), uTaps: L.taps || 96 }); g.tri(); return F.softT;
  }

  // ---- called by drawTriangles, inside its passes
  geo(s, w, h) { const eye = this.main, own = s.own || {}; this.begin(); this.run(this.lists.solid.filter(x => !x.o.userData?.noAO && !x.m.isLineBasicMaterial), 'geo', this.told(eye, w, h, own)); this.end(); }
  shade(s, w, h) { const { gl } = this, eye = this.main, all = this.told(eye, w, h, s.own); this.begin(); if (!s.wire) { if (!all.uSolid) this.nearest(this.lists.solid, all); this.run(this.lists.solid, 'shade', all); this.inked(all); this.askSeen(eye); } if (!s.wire && !all.uSolid) this.sky(eye); if (s.wire) this.run([...this.lists.solid, ...this.lists.clear], 'shade', { ...all, uSolid: 2, uSolidC: s.wire }, true); else this.run(this.lists.clear, 'shade', all); this.end(); void gl; }
  // how far off the nearest solid thing is, before anything is lit: lamps and shadows are then only worked out for what shows. It lies a hair further back than the thing itself, so the picture is the same.
  // Worth it where light is dear and things stand in front of each other, such as a room with several lamps. Off unless stage.first = true
  nearest(list, all) { if (!this.first) return; const { gl } = this, L = list.filter(({ o, m }) => o.isMesh && !m.alphaToCoverage && !m.polygonOffset && m.depthWrite !== false && m.depthTest !== false); if (L.length < 2) return; gl.colorMask(false, false, false, false); this.run(L, 'first', all); gl.colorMask(true, true, true, true); }
  // ink round people: a copy of each a little bigger, turned inside out and drawn in ink behind it. userData.ink says who has it; by default, whatever has joints
  inked(all) { if (!(all.uPaint?.[2] > 0)) return; const L = this.lists.solid.filter(({ o, m }) => isFolk(o) && !(m.alphaTest > 0) && !m.alphaToCoverage); if (L.length) this.run(L, 'ink', all); }
  // who throws a shadow from the lamps that follow the player
  shadows() {
    const { gl } = this, g = this.e.g, L = this.lamps, S = this.shadowSize || 1024; if (!L.length) return; if (!this.lampT || this.lampS !== S) { g.free(this.lampT); this.lampT = g.shadows(S, 8); this.lampS = S; this.lampF ||= g.hold('Framebuffer', gl.createFramebuffer(), 0); }
    this.begin(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.lampF); L.forEach((l, i) => {
      const c = l.about, r = l.radius; let P, V; if (l.sun) { const W = M.look(l.at, [0, 0, 0]), t = 2 * r / S; let at = c; for (const k of [0, 4]) { const x = [W[k], W[k + 1], W[k + 2]], d = V3dot(at, x), m = Math.round(d / t) * t - d; at = [at[0] + x[0] * m, at[1] + x[1] * m, at[2] + x[2] * m]; } V = M.inv(M.look([at[0] + l.at[0] * 12, at[1] + l.at[1] * 12, at[2] + l.at[2] * 12], at)); P = M.proj(r, r, 0, 0, .05, 12 + r * 3, true); l.push = t * 1.5; l.span = .5 / r; l.reach = 12 + r * 3; }
      else { const d = Math.hypot(l.at[0] - c[0], l.at[1] - c[1], l.at[2] - c[2]), t = Math.min(1.6, r / Math.max(d, .1)); V = M.inv(M.look(l.at, c, Math.abs(l.at[0] - c[0]) + Math.abs(l.at[2] - c[2]) < .05 * d ? [0, 0, 1] : undefined)); P = M.proj(t, t, 0, 0, .12, d + r * 2.5, false); l.push = 2 * r / S * 1.8; l.span = .5 / t; l.reach = d + r * 2.5; } l.VP = M.mul(P, V);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.lampT, 0, i); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, S, S); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); if (!((l.dim ?? 1) > .01)) return; const eye = { VP: l.VP, V, at: l.at, fwd: [0, -1, 0] }, q = this.collect(this.scene, eye, o => o.castShadow && !o.userData?.still); this.run(q.solid.concat(q.clear.filter(x => x.m.alphaTest > 0 && !/Soft$/.test(x.m.name))), 'depth', this.told(eye, S, S)); }); this.end();
  }
  // everything put in order for one picture. Call before the engine draws
  ready(scene, cam) { if (this.lamps.length > 8) throw new FuseError('unsupported', 'A stage has room for eight lamps at a time.'); this.scene = scene; this.frame = (this.frame | 0) + 1; scene.updateMatrixWorld(); if (!cam.parent) cam.updateMatrixWorld(); if (this.frame - (this.swept | 0) > 600) { for (const [S, q] of this.poses) if (q.at < this.swept) { this.e.g.free(q.tex); this.poses.delete(S); } this.swept = this.frame; } /* joints of people who have gone */ this.tally = { draws: 0, triangles: 0 }; this.shadows(); this.main = this.eye(cam); this.lists = this.unseen(this.collect(scene, this.main)); const L = this.lens; this.e.setCamera({ matrix: this.main.W, projectionMatrix: this.main.P, near: cam.near, far: cam.far, ...(L?.aperture > 0 && { aperture: L.aperture, focus: L.focus }) }); }
  // the scene from somewhere else, into a picture a surface can wear
  letGo(target) { const q = this.targets.get(target); if (q) { this.e.g.free(q.tex, q.d, q.fb, q.mc, q.mf); this.targets.delete(target); } }
  into(target, scene, cam, hide = []) {
    const { gl } = this, g = this.e.g, { width: w, height: h } = target; let q = this.targets.get(target); if (!q || q.w !== w || q.h !== h) { this.letGo(target); target.on.add(this); const ms = g.ms; q = { w, h, tex: g.tex2(w, h, gl.RGBA16F, 0, 0, null, gl.LINEAR), d: g.rb(w, h, gl.DEPTH_COMPONENT24, ms, 4), mc: ms ? g.rb(w, h, gl.RGBA16F, ms, 8) : null }; q.fb = g.fbo([q.tex], ms ? undefined : q.d); q.mf = ms ? g.fbo([q.mc], q.d) : q.fb; this.targets.set(target, q); }
    const was = this.scene, vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); this.scene = scene; this.frame = (this.frame | 0) + 1; scene.updateMatrixWorld(); const eye = this.eye(cam); gl.bindFramebuffer(gl.FRAMEBUFFER, q.mf); gl.viewport(0, 0, w, h); const s = target.scissor; if (s) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...s); } gl.disable(gl.BLEND); gl.colorMask(true, true, true, true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const L = this.collect(scene, eye), all = this.told(eye, w, h, { ...this.styleU }); this.begin(); this.run(L.solid, 'shade', all); this.sky(eye); this.run(L.clear, 'shade', all); this.end(); if (q.mf !== q.fb) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, q.mf); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, q.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); } gl.disable(gl.SCISSOR_TEST); hide.forEach((o, i) => o.visible = vis[i]); this.scene = was;
  }
  depthPic(n) { const { gl } = this, g = this.e.g, t = g.hold('Texture', gl.createTexture(), n * n * 4); gl.activeTexture(gl.TEXTURE0 + FILLING); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); return t; }
  // a whole place as the sun sees it, kept until it is asked for again. Read with a sampler2DShadow
  sunPicture(scene, cam, n, old, want) {
    const { gl } = this, g = this.e.g, q = old && old.n === n && old.of === this.progs ? old : { n, of: this.progs, tex: this.depthPic(n), isDepth: true, kind: gl.TEXTURE_2D }; q.fb ||= g.hold('Framebuffer', gl.createFramebuffer(), 0); if (old && old !== q && old.of === this.progs) g.free(old.tex, old.fb); const was = this.scene; this.scene = scene; this.frame = (this.frame | 0) + 1; scene.updateMatrixWorld(); const eye = this.eye(cam); gl.bindFramebuffer(gl.FRAMEBUFFER, q.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, q.tex, 0); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, n, n); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); const L = this.collect(scene, eye, want); this.begin(); this.run(L.solid.concat(L.clear.filter(x => x.m.depthWrite !== false)), 'depth', this.told(eye, n, n)); this.end(); this.scene = was; return q;
  }
  // what a room full of lamps can see, a layer each: every lamp hangs at `at` and shines down, as wide as `tan`. A surface asks it whether a lamp reaches a place.
  // only: which layers to draw again. want: which things count. Gives { raw, tex, kind, at (one mat4 after another) }, to hand to a sampler2DArrayShadow
  lampPictures(scene, lamps, { size = 1024, count = lamps.length, old = null, only = null, want } = {}) {
    const { gl } = this, g = this.e.g; let q = old; if (!q || q.size !== size || q.count !== count || q.of !== this.progs) { if (q && q.of === this.progs) g.free(q.tex, q.fb); q = { raw: 1, kind: gl.TEXTURE_2D_ARRAY, size, count, of: this.progs, tex: g.shadows(size, count), fb: g.hold('Framebuffer', gl.createFramebuffer(), 0), at: new Float32Array(16 * count) }; only = null; }
    const was = this.scene; this.scene = scene; this.frame = (this.frame | 0) + 1; if (!only) scene.updateMatrixWorld(); this.begin(); gl.bindFramebuffer(gl.FRAMEBUFFER, q.fb); gl.drawBuffers([gl.NONE]); gl.viewport(0, 0, size, size); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearDepth(1);
    for (const i of only || lamps.keys()) { const l = lamps[i]; if (!l) continue; const t = l.tan || 2.2, V = M.inv(M.look(l.at, [l.at[0], l.at[1] - 1, l.at[2]], [0, 0, 1])), VP = M.mul(M.proj(t, t, 0, 0, l.near || .3, l.far || 30, false), V); q.at.set(VP, i * 16); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, q.tex, 0, i); gl.clear(gl.DEPTH_BUFFER_BIT); const eye = { VP, V, at: l.at, fwd: [0, -1, 0] }, L = this.collect(scene, eye, want); this.run(L.solid.concat(L.clear.filter(x => x.m.alphaTest > 0)), 'depth', this.told(eye, size, size)); }
    this.end(); this.scene = was; return q;
  }
  // what shiny things reflect: the scene looked at all round from one spot, and blurred step by step
  lookAround(scene, at, cam, hide = []) {
    const { gl } = this, g = this.e.g, N = 128, faces = g.arr(N, N, 6, gl.RGBA16F, 1, gl.LINEAR), d = g.rb(N, N, gl.DEPTH_COMPONENT24, 0, 4), fb = g.hold('Framebuffer', gl.createFramebuffer(), 0), vis = hide.map(o => o.visible), was = this.scene; hide.forEach(o => o.visible = false); this.scene = scene; this.frame = (this.frame | 0) + 1; scene.updateMatrixWorld();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    FACES.forEach(([f, up], i) => { const W = M.look(at, [at[0] + f[0], at[1] + f[1], at[2] + f[2]], up), P = M.proj(1, 1, 0, 0, cam.near, cam.far, false), V = M.inv(W), eye = { V, P, W, VP: M.mul(P, V), at, fwd: f }; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, faces, 0, i); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, N, N); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const L = this.collect(scene, eye), all = this.told(eye, N, N, { uSnap: [0, 0, 0, 0] }); this.begin(); this.run(L.solid, 'shade', all); this.sky(eye); this.run(L.clear, 'shade', all); this.end(); });
    const lv = 10, env = g.tex2(512, 256, gl.RGBA16F, 0, 0, null, gl.LINEAR, lv), ef = g.fbo([env]); gl.bindTexture(gl.TEXTURE_2D, env); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); const R = this.roundP ||= {}; if (R.of !== this.progs) { R.q = this.build(...STAGE_ROUND); R.of = this.progs; } g.flat(ef, 512, 256); this.begin(); this.use(R.q); this.put(R.q.u.uFaces, { raw: 1, tex: faces, kind: gl.TEXTURE_2D_ARRAY }); g.tri(); this.end(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, env); gl.generateMipmap(gl.TEXTURE_2D);
    const spec = g.arr(256, 128, 7, gl.RGBA16F, 1, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const sf = g.hold('Framebuffer', gl.createFramebuffer(), 0); for (let i = 0; i < 7; i++) { g.flat(sf, 256, 128); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, spec, 0, i); const q = g.use('spec'); g.set(q, { uEnv: env, uRough: Math.pow(i / 6, 2), uTop: lv - 1, uN: [512, 256] }); g.tri(); }
    g.free(faces, d, fb, env, ef, sf, this.around?.spec); this.around = { spec }; hide.forEach((o, i) => o.visible = vis[i]); this.scene = was;
  }
  // build every program a scene needs with the page left free
  async prepare(root, told) { const all = [], k = this.e.options?.stylised, hull = k?.style === 'cel' && k.cel.hull > 0; root.traverse(o => { if (!o.material || !o.geometry || !(o.isMesh || o.isPoints || o.isLine)) return; for (const m of [].concat(o.material)) { all.push(this.program(o, m, 'shade')); if (!m.transparent) all.push(this.program(o, m, 'geo')); all.push(this.program(o, m, 'depth')); if (hull && isFolk(o) && !m.transparent) all.push(this.program(o, m, 'ink')); } }); const list = [...new Set(all)]; let left = list, was = -1; for (let i = 0; i < 2400; i++) { left = left.filter(p => !this.done(p)); if (left.length !== was) told?.(1 - (was = left.length) / Math.max(1, list.length)); if (!left.length) break; await new Promise(r => setTimeout(r, 25)); } } // told: how far along it is, 0 to 1
}
const isFolk = o => o.userData?.ink ?? !!o.isSkinnedMesh;
const V3dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mulInto = (o, at, a, b) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[at + c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; };
const SAME3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const lie = t => { if (!t || !t.repeat) return SAME3; const c = Math.cos(t.rotation), s = Math.sin(t.rotation), sx = t.repeat.x, sy = t.repeat.y, cx = t.center.x, cy = t.center.y; if (!t.rotation && sx === 1 && sy === 1 && !t.offset.x && !t.offset.y) return SAME3; return [sx * c, -sy * s, 0, sx * s, sy * c, 0, -sx * (c * cx + s * cy) + cx + t.offset.x, -sy * (-s * cx + c * cy) + cy + t.offset.y, 1]; };

Object.assign(Engine.prototype, {
  // the stage of this engine, made the first time it is asked for
  getStage() { this.check(); if (!this.stage) { this.stage = new Stage(this); this.on('restored', () => this.stage.reset()); } return this.stage; },
  // draw what is there now, at once: for a game with a loop of its own. False while the programs it needs are still being built
  drawNow() {
    if (this.lost || this.dead || this.busy || !this.flat) return false; this.arrange(); this.sendRows(); const s = this.now(); if (s.mode === 'rendered') s.mode = 'preview'; const o = s.options, c = this.canvas, styl = ![null, 'cel'].includes(styleFor(s.mode, o)), cell = this.cellNow(s.mode), big = styl || cell > 1, k = o.resolution * this.scaleNow(performance.now(), true), w = big ? Math.ceil(c.width / cell) : Math.max(8, Math.round(c.width * k)), h = big ? Math.ceil(c.height / cell) : Math.max(8, Math.round(c.height * k)); this.live ||= {}; if (!this.g.all(this.drawsWith(s.mode, s))) return false;
    const F = this.live.F = this.liveSet(w, h, styl ? 0 : this.g.ms); this.drawTriangles(F, s, 0); this.present(F.accT, big ? [c.width / cell / w, c.height / cell / h] : [1, 1], big, [w, h]); return true;
  },
  // what the stage's surfaces are told in each mode
  stageSet(s, own, w, h) { const o = s.options, m = s.mode; this.stage.styleU = own?.draw || {}; return { wire: m === 'wireframe' ? [.86, .9, .95, 0] : null, own: { ...(own?.draw || {}), uSolid: m === 'solid' ? { studio: 1, clay: 2, metal: 3 }[o.solid.light] || 1 : 0, uSolidC: [...(o.solid.single || [.75, .75, .77]), o.solid.colour === 'single' ? 0 : 1] } }; }
});
FuseEngine.StageTarget = StageTarget;
FuseEngine.simplify = simplify;
