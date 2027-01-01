// ---- the stylised mode's other looks. 'pixel' is the one it has always had, drawn by the programs in 50-shaders.js just as before. The three here have programs of their own,
// made from those by changing a few lines, so a page that never asks for them compiles nothing more and its pictures stay the same to the last bit.
//   cel       light in a few flat bands, ink round shapes and along their edges, drawn at the full size and smoothed
//   handheld  four shades and ordered dither, about 144 dots along the short side
//   console   an early 3D console: about 240 dots, corners that jump to whole dots, pictures laid on without perspective, 15-bit colour
const STYLES = { pixel: { shade: 'shade', geo: 'geo', join: 'join' }, cel: { shade: 'celShade', geo: 'celGeo', join: 'celJoin' }, handheld: { shade: 'shade', geo: 'geo', join: 'handJoin' }, console: { shade: 'conShade', geo: 'conGeo', join: 'conJoin' } };
const SHADES = { // dark to light, in display colours
  green: [[.059, .220, .059], [.188, .384, .188], [.545, .675, .059], [.608, .737, .059]],
  grey: [[.102, .110, .102], [.345, .353, .325], [.643, .651, .584], [.878, .878, .800]],
  warm: [[.176, .094, .129], [.486, .247, .227], [.827, .537, .333], [.984, .886, .690]]
};
// Ready-made sorts of cartoon. Each is a whole set of the cel settings, so changing from one to another leaves nothing behind, and any of them is a place to start from.
const CEL0 = { bands: 3, soft: 0, shadow: .55, line: 2, lineColour: [.05, .04, .08], creases: 1, rim: .25, fade: 0, hull: 0, flat: 0, pop: 0, hatch: 0, dots: 0, shadowColour: [.58, .69, 1] };
const CELS = Object.fromEntries(Object.entries({
  classic: {}, // flat bands and an even line
  street: { line: 1.7, lineColour: [.07, .04, .07], creases: .55, rim: .12, fade: 26, hull: 2.6, flat: .85, pop: .3 }, // bright, clean, thick round people
  comic: { bands: 4, shadow: .68, line: 2.4, lineColour: [.03, .02, .02], creases: 1, rim: .08, fade: 45, hull: 3.4, flat: .7, pop: .12, hatch: .85, shadowColour: [1, .86, .78] }, // heavy ink and pen strokes in the shade
  racer: { bands: 2, shadow: .42, line: 1.1, lineColour: [.10, .08, .14], creases: .25, rim: .35, fade: 18, hull: 1.6, flat: 1, pop: .5, shadowColour: [.55, .62, 1] }, // thin line, strong flat colour
  hero: { bands: 2, shadow: .8, line: 2.6, lineColour: [.02, .01, .04], creases: .35, rim: .5, fade: 24, hull: 4.6, flat: .95, pop: .45, dots: .8, shadowColour: [.72, .55, 1] }, // thick ink, dark shade, printed dots
  storybook: { bands: 4, soft: .7, shadow: .32, line: 1, lineColour: [.22, .15, .14], creases: 0, rim: .1, fade: 14, hull: 1.4, flat: .6, pop: .08, shadowColour: [.8, .74, 1] } // soft and light, hardly any line
}).map(([k, v]) => { const c = { ...CEL0, ...v }; for (const n of ['lineColour', 'shadowColour']) c[n] = Object.freeze([...c[n]]); return [k, Object.freeze(c)]; }));
// a few flat tones in place of a picture's own, and what a pen or a printer leaves in the shade. Both are fixed to the screen
const PAINT = `uniform vec4 uMark; uniform vec3 uPaintS;
vec3 painted(vec3 c0,float q,float w0){ float v=max(lum(c0),1e-3),z=log2(v)*q,f=fwidth(z),w=w0>0.?w0:clamp(f*1.2,.12,1.),t=exp2((floor(z)+smoothstep(.5-w*.5,.5+w*.5,fract(z)))/q); vec3 c=c0*mix(1.,t/v,uPaint.x*(1.-smoothstep(.6,1.6,f))); return max(mix(vec3(lum(c)),c,1.+uPaint.y),vec3(0.)); }
float marks(float dark){ if(uMark.x+uMark.y<=0.||dark<.02)return 1.; vec2 q=gl_FragCoord.xy/uMark.z; float l=abs(fract((q.x+q.y)*.75)-.5)*2.,h=1.-smoothstep(dark*.42,dark*.42+.22,l),l2=abs(fract((q.x-q.y)*.75)-.5)*2.; h=max(h,(1.-smoothstep(.2,.42,l2))*smoothstep(.75,1.,dark)); float r=dark*.6,d=1.-smoothstep(r-.12,r+.12,length(fract(vec2(q.x+q.y,q.x-q.y)*.6)-.5)); return 1.-.5*max(h*uMark.x,d*uMark.y); }
`;
const STYLE_SETS = { cel: { bands: [2, 4], soft: [0, 1], shadow: [0, 1], line: [0, 8], creases: [0, 1], rim: [0, 1], fade: [0, 1e6], hull: [0, 12], flat: [0, 1], pop: [0, 1], hatch: [0, 1], dots: [0, 1], lineColour: 3, shadowColour: 3 }, handheld: { rows: [16, 1080], dither: [0, 1], contrast: [.25, 4], outline: [0, 1], palette: 'shades' }, console: { rows: [16, 1080], snap: [0, 8], affine: [0, 1], texels: [8, 4096], levels: [2, 256], dither: [0, 1], outline: [0, 1], fog: [0, 1e6], fogColour: 3 } };
const threeOf = v => Array.isArray(v) && v.length === 3 && v.every(x => x >= 0 && x <= 1), fourOf = v => Array.isArray(v) && v.length === 4 && v.every(threeOf);
function checkStylised(d) {
  if (d == null || typeof d !== 'object') return; if (d.style !== undefined) oneOf(d.style, Object.keys(STYLES), 'style');
  for (const k in STYLE_SETS) { const set = d[k]; if (set == null) continue; if (typeof set !== 'object') throw unsure(`${k} is a list of settings: ${Object.keys(STYLE_SETS[k]).join(', ')}.`); for (const n in set) {
    const rule = STYLE_SETS[k][n], v = set[n]; if (v === undefined) continue; if (!rule) throw unsure(`${k} has no setting called ${n}: it has ${Object.keys(STYLE_SETS[k]).join(', ')}.`);
    if (rule === 3) { if (!(threeOf(v) || v === null && n === 'fogColour')) throw unsure(`${n} is three numbers from 0 to 1.`); }
    else if (rule === 'shades') { if (!(fourOf(v) || typeof v === 'string' && Object.hasOwn(SHADES, v))) throw unsure(`palette is ${Object.keys(SHADES).join(', ')}, or four colours from dark to light, each three numbers from 0 to 1.`); }
    else if (!(+v >= rule[0] && +v <= rule[1])) throw unsure(`${n} is a number from ${rule[0]} to ${rule[1]}.`); } }
}
const styleFor = (mode, options) => mode === 'stylised' && options.stylised && STYLES[options.stylised.style] ? options.stylised.style : mode === 'stylised' ? 'pixel' : null;
// how many of the picture's dots make one of the style's own
const cellOf = (style, o, w, h) => style === 'pixel' ? Math.max(1, Math.round(h / o.stylised.rows)) : style === 'handheld' || style === 'console' ? Math.max(1, Math.round(Math.min(w, h) / o.stylised[style].rows)) : 1;

// a soft-edged shadow is looked up in a different pattern at each dot, which would show as grain in flat colours and in big dots: here they all use the same one
const STEADY_SHADOW = [['float a=noise1(gl_FragCoord.xy)*6.2832,sum=0.;', 'float a=0.,sum=0.;'], ['*r*uSlot[s].y,', '*r*uSlot[s].y*.45,']], change = (src, list) => list.reduce((s, [a, b]) => put1(s, a, b), src);
// How much of the light that could fall here does, as a part of one: that is what is cut into bands, so they fall in the same places in a dim room as in the sun.
const CEL_FS = change(SHADE_FS, [...STEADY_SHADOW, ['uniform bool uStand;', 'uniform bool uStand; uniform vec4 uToon,uPaint;'], ['vec3 shIrr(', PAINT + 'vec3 shIrr('],
  [' for(int i=0;i<uLightN;i++){', ' vec3 tD=vec3(0.),tP=vec3(0.),tC=vec3(0.); float tK=0.,tH=0.;\n for(int i=0;i<uLightN;i++){'],
  ['E*=tail(d,v.a); }', 'E*=tail(d,v.a); }\n  { vec3 e=L*lum(E)/PI; if(ty==0)tD+=e; else tP+=e; tC+=E/PI; }'],
  [' if(only)sun+=lum(E)', ' tK+=lum(E)/PI*nd*sh; tH=max(tH,pow(clamp(dot(N,normalize(L+V)),0.,1.),exp2(1.+9.*(1.-rough)))*step(.4,sh)); if(only)sun+=lum(E)'],
  [' float al1=m.mode==2', ` { vec3 a0=max(uSH[0]*uEnvK,vec3(0.)),a1=vec3(lum(uSH[3]*uEnvK),lum(uSH[1]*uEnvK),lum(uSH[2]*uEnvK)); float A0=lum(a0),A1=length(a1),lo=max(0.,A0-A1),far=length(tP),top=length(tD)+far+A0+A1;
  float x=clamp((tK+lum(max(shIrr(envTurn(N))*uEnvK,vec3(0.)))-lo)/max(top-lo,1e-6),0.,1.),y=pow(x,.8)*uToon.x,w=clamp(max(fwidth(y),uToon.y),.02,1.),lv=clamp((floor(y)+smoothstep(1.-w,1.,fract(y)))/(uToon.x-1.),0.,1.);
  float z=log2(max(far,1e-6))*1.5,zw=clamp(max(fwidth(z),uToon.y),.02,1.),near=far>1e-5?exp2((floor(z)+smoothstep(1.-zw,1.,fract(z))+.5)/1.5):0.; // pools of light come in steps too
  vec3 all=tC+a0,hl=all/max(lum(all),1e-6),ha=mix(hl,a0/max(A0,1e-6),A0>1e-5?.5:0.); float M=(length(tD)+near+A0+A1)*.88,g=smoothstep(.5,.5+max(.06,uToon.y*.5),tH)*clamp(1.35-rough*1.8,0.,1.);
  if(uPaint.x>0.||uPaint.y>0.)m.base.rgb=painted(m.base.rgb,1.7,.5); vec3 tone=mix(vec3(1.),uPaintS,uPaint.x>0.?.6*(1.-lv):0.)*marks(1.-lv);
  df=m.base.rgb*tone*(1.-.35*m.metal)*(1.-m.trans)*mix(ha,hl,lv)*M*mix(1.-uToon.z,1.,lv); sp=mix(vec3(1.),m.base.rgb,m.metal)*g*M*.6; cf=0.; cs=vec3(0.); }
 float al1=m.mode==2`]]);

// Ink. A dot is on a line when something nearer stands in front of the surface it is on, or when the surface turns sharply there. "In front" is measured from the surface itself, so a floor or a hill
// seen along its length is not taken for a step, one dot by itself is not a line (a sliver in a model would be a speck of ink), and it has to be a fair part of the height of the view, so far off things do not fill up with ink. The pen is as wide wherever it is.
const CEL_JOIN = put1(JOIN2_FS.replace(/\n float ed=0\.;[^\n]*\n/, () => `
 float ed=0.; if(uInk.w>0.&&uPen.x>0.){ bool none=g.w<=0.; vec3 P=at(vUv,g.w),n=none?vec3(0.,0.,1.):normalize(g.xyz); bool folk=!none&&length(g.xyz)<.75&&length(g.xyz)>.375; float inner=0.,outer=0.,first=none?1e6:g.w; for(int i=0;i<16;i++){ float a=float(i)*.7854+(i<8?0.:.3927); vec2 j=vUv+vec2(cos(a),sin(a))*uPen.x*(i<8?1.:.5)*e; vec4 s=texture(uG,j); if(s.w==0.||s.w<0.&&(none||base))continue; s.w=abs(s.w); if(length(s.xyz)<.75)continue; /* skip fine surfaces and people with their own ink */ float k=0.;
  if(none)k=1.; else { float t=(uFlat>.5?1.:s.w)*uLens.y*.016,in1=dot(at(j,s.w)-P,n); if(s.w<g.w)k=smoothstep(t,2.*t,in1); if(i>7&&abs(in1)<2.*t&&!base)k=max(k,smoothstep(.72,.5,dot(normalize(s.xyz),n))*uPen.y); } if(k>0.)first=min(first,s.w); if(i<8)outer+=k; else inner+=k; } float far=uInkFar>0.?first/uInkFar:0.; ed=folk?0.:max(clamp(inner-1.,0.,1.),clamp(outer*.65-.45,0.,1.)*(1.-smoothstep(.08,.45,far)))*(1.-smoothstep(.22,.9,far)); if(uInkFar>0.&&!none)ed*=max(smoothstep(.03,.08,(g.w-first)/g.w),smoothstep(.1,.3,abs(dot(n,normalize(P))))); } // thinner, then fainter, then gone
 if(uPen.z>0.&&g.w>0.&&!base){ vec3 n=normalize(g.xyz); float s=length(n.xy),t=(uFlat>.5?1.:g.w)*uLens.y*.05; vec2 j=vUv+n.xy/max(s,1e-4)*uPen.w*e; vec4 b=texture(uG,j); if(s>.45&&(b.w==0.||dot(at(vUv,g.w)-at(j,abs(b.w)),n)>t))c.rgb+=(c.rgb*1.1+.12*c.a)*uPen.z*smoothstep(-.35,.05,n.y); } // light caught along the rim, on the upper side
 if(uInkOnly){ float k=ed*uInk.w; o=vec4(mix(c.rgb,uInk.rgb*uInk.rgb,k),max(c.a,k)); return; } // before a lens, so the ink goes soft with what it is drawn on
`), 'uniform vec4 uBack,uFx,uCrush;', 'uniform vec4 uBack,uFx,uCrush,uInk,uPen; uniform float uInkFar; uniform bool uInkOnly;').replace(' r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w); c.a=max(c.a,ed*uFx.w);', ' r=mix(r,uInk.rgb,ed*uInk.w); c.a=max(c.a,ed*uInk.w);');
if (!CEL_JOIN.includes('uPen.z>0.') || !CEL_JOIN.includes('r,uInk.rgb')) throw Error('The join shader has changed: see the ink in 71-styles.js');

const CRUSH = 'r=pow(r,vec3(.94))*vec3(1.03,1.,.96); r=(r-.5)*1.06+.5; r=floor(clamp(r+bayer(px)*uCrush.y/uCrush.x,0.,1.)*uCrush.x+.5)/uCrush.x;';
// An outline is dark on what is light and light on what is dark: with four shades a dark shape on a dark ground would be lost.
const HAND_JOIN = change(JOIN2_FS, [[' r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w);', ' r=mix(r,mix(vec3(.52),r*.1,smoothstep(.2,.32,dot(r,vec3(.299,.587,.114)))),ed*uFx.w);'], ['uniform vec4 uBack,uFx,uCrush;', 'uniform vec4 uBack,uFx,uCrush; uniform vec3 uShades[4];'], [CRUSH, 'r=uShades[int(floor(clamp((dot(r,vec3(.299,.587,.114))-.5)*uCrush.z+.5+bayer(px)*uCrush.y/3.,0.,1.)*3.+.5))];']]);
const CON_JOIN = change(JOIN2_FS, [['uniform vec4 uBack,uFx,uCrush;', 'uniform vec4 uBack,uFx,uCrush,uFog; uniform float uFogEnd;'], [CRUSH, 'r=floor(clamp(r+bayer(px)*uCrush.y/uCrush.x,0.,1.)*uCrush.x+.5)/uCrush.x;'],
  [' float had=c.a;', ' float mist=uFogEnd>0.&&g.w>0.?clamp((length(at(vUv,g.w))/uFogEnd-.4)/.6,0.,1.):0.; if(uFog.w<=0.)c*=1.-mist;\n float had=c.a;'], [' r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w);', ' if(uFog.w>0.)r=mix(r,uFog.rgb,mist*had); r=mix(r,r*vec3(.10,.09,.16),ed*uFx.w*(1.-mist));'], ['c.a=max(c.a,ed*uFx.w);', 'c.a=max(c.a,ed*uFx.w*(1.-mist));']]);
// Corners go to the nearest whole dot, and a picture's place is spread evenly over the screen: each is sent multiplied by its corner's depth, with the depth beside it, which undoes what the card does for perspective.
// A corner behind the camera has no place on the screen, so it stays as it is and counts as very near. Games of the time cut a floor into many small pieces to keep it in hand. Ours may be two triangles
// a hundred metres long, so how far a picture may stray is held to about a tenth of it: it bends and jumps at the seams, and can still be made out.
const CON_VS = change(DRAW_VS, [['out vec4 vUv,vCol;', 'uniform vec4 uSnap; out vec4 vUv,vUvW,vCol; out float vW;'], ['gl_Position=uVP*vec4(aPos,1.); }', 'vec4 p=uVP*vec4(aPos,1.); vW=max(p.w,1e-3); vUvW=vec4(aUv,aUv1)*vW; if(uSnap.z>0.&&p.w>1e-3){ vec2 s=uSnap.xy/uSnap.z; p.xy=floor(p.xy/p.w*s+.5)/s*p.w; } gl_Position=p; }']]);
const conFrag = s => change(s, [['//parts', partsOf(PARTS.filter(p => p !== 'BUMP')) + 'uniform float uDots;'], ['in vec4 vUv,vCol;', 'in vec4 vUv,vUvW,vCol; in float vW; uniform vec4 uSnap;\nvec4 bent(){ vec4 d=vUvW/vW-vUv; return vUv+d*uSnap.w*.1/(.1+vec2(length(d.xy),length(d.zw)).xxyy); }\n#define vUv bent()\n'], ['Ng=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(Ng,V)<0.)Ng=-Ng; vec3 N=normalize(vN); return dot(N,Ng)<0.?-N:N;', 'vec3 N=normalize(vN); if(dot(N,V)<-.25)N=-N; Ng=N; return N;'],
  ['textureGrad(S,vec3(uvFix(T,UV,N),T.x),T.y>15.?vec2(0.):gx,T.y>15.?vec2(0.):gy)', 'chunky(S,T,uvFix(T,UV,N),N)'], ['vec2 turned(', 'vec4 chunky(sampler2DArray S,vec4 T,vec2 uv,float N){ float n=T.y>15.?N:min(N,uDots); return textureLod(S,vec3((floor(uv*n)+.5)/n,T.x),log2(N/n)); } // one dot of a small picture, and never a mixture\nvec2 turned(']]);
const CON_FS = change(conFrag(SHADE_FS), [...STEADY_SHADOW, ['dif=m.base.rgb*(1.-m.metal)*', 'dif=m.base.rgb*(1.-.7*m.metal)*'], [' float al1=m.mode==2', ' sp*=.3; float al1=m.mode==2']]), CON_GEO = conFrag(GEO_FS);
// A quarter in the sides flag opts out of cel outlines. A quarter-length
// normal preserves direction and depth, distinct from half-length character
// normals. An object in front can still draw its outline over this surface.
const CEL_GEO = change(GEO_FS, [['mat3(uV)*N,', 'mat3(uV)*N*(fract(mt(vM,3).y)>.125?.25:1.),']]);
Object.assign(PROGRAMS, { celGeo: [DRAW_VS, CEL_GEO], celShade: [DRAW_VS, CEL_FS], celJoin: [FULL, CEL_JOIN], handJoin: [FULL, HAND_JOIN], conShade: [CON_VS, CON_FS], conGeo: [CON_VS, CON_GEO], conJoin: [FULL, CON_JOIN] });

// what those programs are told, on top of what every mode is
const styleNumbers = (style, o, w, h) => {
  const k = o.stylised[style]; if (style === 'cel') { const px = Math.max(1, k.line * h / 720); return { draw: { uToon: [Math.round(k.bands), k.soft, k.shadow, 0], uPaint: [k.flat || 0, k.pop || 0, (k.hull || 0) * 2 / 720, k.hull || 0], uPaintC: k.lineColour, uMark: [k.hatch || 0, k.dots || 0, 7 * h / 720, 0], uPaintS: (s => { const l = .2126 * s[0] + .7152 * s[1] + .0722 * s[2]; return s.map(v => v / Math.max(l, .05)); })(k.shadowColour || CEL0.shadowColour) }, join: { uInkOnly: false, uInkFar: k.fade || 0, uInk: [...k.lineColour, k.line > 0 ? 1 : 0], uPen: [px, k.creases, k.rim, Math.max(1.5, 3.5 * h / 720)] }, fx: [0, .2, 0, 0], crush: [0, 0, 0, 0] }; }
  if (style === 'handheld') return { draw: {}, join: { uShades: (typeof k.palette === 'string' ? SHADES[k.palette] : k.palette).flat() }, fx: [.5, .3, 0, .85 * k.outline], crush: [4, k.dither, k.contrast, 0] };
  return { draw: { uSnap: [w / 2, h / 2, +k.snap, +k.affine], uDots: k.texels }, join: { uFogEnd: k.fog, uFog: k.fogColour ? [...k.fogColour, 1] : [0, 0, 0, 0] }, fx: [.5, .3, 0, .85 * k.outline], crush: [k.levels - 1, k.dither, 0, 0] };
};
FuseEngine.STYLES = Object.keys(STYLES); FuseEngine.SHADES = SHADES; FuseEngine.CELS = Object.freeze(CELS);
