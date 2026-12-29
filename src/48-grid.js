// ---- the ground of the live view: a grid without an end, and a backdrop behind the model
// The grid is a sum, not a mesh. For each dot of the screen: where its ray meets the ground, how wide that dot is there (worked out, not guessed
// from its neighbours, so nothing breaks up at the horizon), and from that which lines are far enough apart to draw. Lines that come too close
// together fade out as the next size up takes over, so there is always something there however far away the camera is.
const GRID = `
uniform vec4 uGrid[8]; // 0: height, cell, cells to a bigger one, how strong; 1: half size (0: no end), the least gap in dots, strength from below, smallest level; 2, 3: thin and bigger lines; 4, 5, 6: the x, y and z lines; 7: width in dots, where the horizon fades, dither, shadow floor
uniform vec4 uDrop[4]; // 0: top, kind (1 up the screen, 2 a sky); 1: bottom or ground; 2: horizon; 3: horizon below
vec4 over(vec4 a,vec4 b){ float k=a.a+b.a*(1.-a.a); return vec4((a.rgb*a.a+b.rgb*b.a*(1.-a.a))/max(k,1e-5),k); }
float rule(vec2 s,vec2 w,float c){ vec2 d=abs(fract(s/c-.5)-.5)*c/w,q=clamp(uGrid[7].x*.5+.5-d,0.,1.); return max(q.x,q.y); }
// colour and strength of the grid at a dot. z: how far in front of the camera it is, or below 0 when it lies behind everything
vec4 gridAt(vec2 uv,vec4 lens,vec2 res,float flat_,mat4 cam,out float z){
 z=-1.; vec3 f=-cam[2].xyz,q=vec3(lens.zw+(uv*2.-1.)*lens.xy,-1.),b=abs(f); bool thin=flat_>.5||lens.y<.081; int k=1; bool side=false; if(thin){ if(b.x>.9997){ k=0; side=true; } else if(b.z>.9997){ k=2; side=true; } else side=b.y>.9997; }
 vec3 O=cam[3].xyz,D=mat3(cam)*q,X=cam[0].xyz*(2.*lens.x/res.x),Y=cam[1].xyz*(2.*lens.y/res.y),D0=D; if(flat_>.5){ O+=mat3(cam)*vec3(q.xy,0.); D=f; }
 float h=k==1?uGrid[0].x:0.,den=D[k]; if(abs(den)<1e-7)return vec4(0.); float t=(h-O[k])/den; if(flat_<.5&&t<=0.)return vec4(0.); vec3 P=O+D*t,U,V; // t is the depth too, as the ray is one long along the view
 if(flat_>.5){ U=X-D*(X[k]/den); V=Y-D*(Y[k]/den); } else { U=t*(X-D*(X[k]/den)); V=t*(Y-D*(Y[k]/den)); }
 ivec2 ax=k==1?ivec2(0,2):k==0?ivec2(2,1):ivec2(0,1); vec2 s=vec2(P[ax.x],P[ax.y]),w=max(abs(vec2(U[ax.x],U[ax.y]))+abs(vec2(V[ax.x],V[ax.y])),1e-9);
 float B=uGrid[0].z,e=log(max(w.x,w.y)*uGrid[1].y/uGrid[0].y)/log(B),l=max(ceil(e),uGrid[1].w),g=clamp(l-e,0.,1.); if(l>24.)return vec4(0.); float c=uGrid[0].y*pow(B,l);
 vec4 A=uGrid[2],H=uGrid[3],r=vec4(H.rgb,H.a*rule(s,w,c*B*B)); vec4 m=mix(A,H,g); r=over(r,vec4(m.rgb,m.a*rule(s,w,c*B))); r=over(r,vec4(A.rgb,A.a*g*rule(s,w,c)));
 vec2 line=clamp(uGrid[7].x*.75+.5-abs(s)/w,0.,1.); vec4 a1=uGrid[4+ax.x],a2=uGrid[4+ax.y]; r=over(vec4(a1.rgb,a1.a*line.y),r); r=over(vec4(a2.rgb,a2.a*line.x),r);
 if(uGrid[1].x>0.){ vec2 n=clamp((uGrid[1].x-abs(s))/w+uGrid[7].x*.5+.5,0.,1.); r.a*=n.x*n.y; }
 if(!side&&flat_<.5)r.a*=smoothstep(0.,uGrid[7].y,abs(den)/length(D0)); if(k==1&&!side&&den>0.)r.a*=uGrid[1].z; r.a*=uGrid[0].w; if(!side)z=t; return r; }
float grain(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))))-.5; } // so that a slow change of tone has no steps in it
vec3 dropAt(vec2 uv,vec3 rd,vec2 px){ vec3 c; if(uDrop[0].w<1.5)c=mix(uDrop[1].rgb,uDrop[0].rgb,uv.y); else c=rd.y>0.?mix(uDrop[2].rgb,uDrop[0].rgb,pow(rd.y,.55)):mix(uDrop[3].rgb,uDrop[1].rgb,min(1.,-rd.y*3.)); return uDrop[0].rgb==uDrop[1].rgb&&uDrop[0].w<1.5?c:c+grain(px)/255.; }
`;
const GRID_OF = { height: null, step: null, big: 10, strength: 1, size: 0, gap: 5, below: .5, finer: true, colour: [.33, .33, .33, .5], bigColour: [.40, .40, .40, .6], x: [.75, .16, .18, .9], y: [.3, .6, .1, .9], z: [.15, .32, .75, .9], width: 1, horizon: .05 };
const ink4 = (c, d) => c === false ? [0, 0, 0, 0] : Array.isArray(c) ? [c[0], c[1], c[2], c[3] ?? d[3]] : d;
// options.grid as the shader takes it. floor: the height of the floor, r: the size of the model, soft: this is the live view
function gridNumbers(o, floor, r, soft) {
  const off = !o.grid, q = { ...GRID_OF, ...(o.grid && typeof o.grid === 'object' ? o.grid : {}) }, d = GRID_OF, step = q.step > 0 ? q.step : Math.pow(10, Math.round(Math.log10(r * .35))), big = Math.max(2, Math.round(q.big || 10));
  return [q.height ?? (o.floor ? floor + r * .001 : 0), step, big, off ? 0 : q.strength, q.size || 0, Math.max(2, q.gap), q.below, q.size > 0 || !q.finer ? 0 : -4, ...ink4(q.colour, d.colour), ...ink4(q.bigColour, d.bigColour), ...ink4(q.x, d.x), ...ink4(q.y, d.y), ...ink4(q.z, d.z), Math.max(1, q.width), Math.max(1e-4, q.horizon), soft ? 1 : 0, o.floor && o.floor.shadow ? 1 : 0];
}
// options.backdrop: { top, bottom } up the screen, or with horizon (and horizonLow) a plain sky that turns with the camera. Screen colours, 0 to 1.
// It is only for the live view. In Wireframe and Solid it takes the place of the world; in the others a world that can be seen comes first.
function dropNumbers(s) {
  const b = s.options.backdrop, plain = s.mode === 'solid' || s.mode === 'wireframe'; if (!b || s.options.transparent || !plain && s.back[3] === .4) return new Array(16).fill(0); const t = b.top || [.2, .2, .2], u = b.bottom || t, h = b.horizon;
  return [...t.slice(0, 3), h ? 2 : 1, ...u.slice(0, 3), 0, ...(h || u).slice(0, 3), 0, ...(b.horizonLow || h || u).slice(0, 3), 0];
}
