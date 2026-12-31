// Fuse Upscale, part of Fuse Engine 0.10.0. MIT licence, (c) AceMedia. https://fuse.acemedia.ninja
(function (root) {
'use strict';
// ---- Fuse Upscale: for a live view drawn at fewer dots than the screen has. It enlarges the finished 3D picture along its edges, then makes it crisp. Lines, labels and pages over it are not touched.
// Use it as engine.setUpscaler(FuseUpscale.create()) with engine.setOptions({ renderScale: 0.75 }).
// How it works, written for this engine from well known methods: which way an edge runs comes from the structure tensor of the brightness round a dot, and the dots are then weighed with Keys' cubic (1981), stretched along the edge.
// The result is held between the four nearest dots, so there are no rings. The second pass moves each dot away from the mean of its neighbours, and never past the brightest or darkest of them. Where they are nearly the same it does nothing, so grain stays quiet.
// uC: the small picture. uBox: how many of its dots are in use. uSharp: 0 to 1. Both passes keep how see-through a dot is.
const GROW = `uniform sampler2D uC; uniform vec2 uBox;
vec4 at(ivec2 i){ return texelFetch(uC,clamp(i,ivec2(0),ivec2(uBox+.5)-1),0); }
float bright(vec4 c){ return dot(c.rgb,vec3(.299,.587,.114))+.5*c.a; }
float keys(float r){ return r<1.?(1.5*r-2.5)*r*r+1.:r<2.?((-.5*r+2.5)*r-4.)*r+2.:0.; }
void main(){
 vec2 p=vUv*uBox-.5,f=fract(p); ivec2 b=ivec2(floor(p)); vec4 c[16]; float l[16];
 for(int j=0;j<4;j++)for(int i=0;i<4;i++){ int k=j*4+i; c[k]=at(b+ivec2(i-1,j-1)); l[k]=bright(c[k]); }
 vec3 t=vec3(0.); for(int j=1;j<3;j++)for(int i=1;i<3;i++){ int k=j*4+i; vec2 g=vec2(l[k+1]-l[k-1],l[k+4]-l[k-4]); t+=vec3(g.x*g.x,g.y*g.y,g.x*g.y)*(i==1?1.-f.x:f.x)*(j==1?1.-f.y:f.y); }
 float e=length(vec2(t.x-t.y,2.*t.z))/(t.x+t.y+.0008),a=.5*atan(2.*t.z,t.x-t.y+1e-9); vec2 n=vec2(cos(a),sin(a)); float along=mix(1.,.62,e*e),across=mix(1.,1.12,e*e);
 vec4 s=vec4(0.); float w=0.; for(int j=0;j<4;j++)for(int i=0;i<4;i++){ vec2 d=vec2(float(i-1),float(j-1))-f; float v=keys(length(vec2(dot(d,n)*across,dot(d,vec2(-n.y,n.x))*along))); s+=c[j*4+i]*v; w+=v; }
 o=clamp(s/w,min(min(c[5],c[6]),min(c[9],c[10])),max(max(c[5],c[6]),max(c[9],c[10]))); }`;
const CRISP = `uniform sampler2D uC; uniform vec2 uBox; uniform float uSharp;
vec4 at(ivec2 i){ return texelFetch(uC,clamp(i,ivec2(0),ivec2(uBox+.5)-1),0); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 c=at(p),n=at(p+ivec2(0,1)),s=at(p-ivec2(0,1)),e=at(p+ivec2(1,0)),w=at(p-ivec2(1,0)),lo=min(c,min(min(n,s),min(e,w))),hi=max(c,max(max(n,s),max(e,w))),d=hi-lo; float k=smoothstep(.02,.1,max(max(d.r,d.g),max(d.b,d.a)))*uSharp*1.6; o=clamp(c+(c-(n+s+e+w)*.25)*k,lo,hi); }`;
// sharpness: 0 only enlarges, 1 is as crisp as it goes
function create({ sharpness = .5 } = {}) { if (!(sharpness >= 0 && sharpness <= 1)) throw new RangeError('sharpness is a number from 0 to 1.'); return { name: 'Fuse Upscale', grow: GROW, crisp: CRISP, sharpness }; }

const FuseUpscale = { create };
if (typeof module !== 'undefined' && module.exports) module.exports = FuseUpscale; else root.FuseUpscale = FuseUpscale;
})(typeof globalThis !== 'undefined' ? globalThis : this);
