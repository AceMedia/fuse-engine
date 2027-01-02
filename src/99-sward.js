// Rooted ribbons for WebGL2. Turn paired triangular cards into two
// tapered sections. Preserve everything after the cards, e.g. petals.
FuseEngine.grass = (() => {
 function ribbons(mesh, count, gain=1, width=1, splay=0) {
  if(!Number.isSafeInteger(count)||count<1||count*4>mesh.v.length||count*2>mesh.f.length||!(gain>0&&width>0&&[gain,width,splay].every(Number.isFinite)))throw RangeError('Invalid grass range')
  const v=mesh.v.slice(),f=[],shape=new Float32Array((v.length+count)*4)
  for(let j=0;j<count;j++){
   const i=j*4,[a,b,c,d]=mesh.v.slice(i,i+4)
   if(mesh.f[j*2].join()!==[i,i+1,i+2].join()||mesh.f[j*2+1].join()!==[i,i+2,i+3].join())throw Error('Grass cards must be ordered from the root')
   const x=(a[0]+b[0])*.5,z=(a[2]+b[2])*.5,h=(c[1]-a[1])*gain
   const ax=(b[0]-a[0])*width,az=(b[2]-a[2])*width
   const length=Math.hypot(ax,az)||1
   const curl=h*splay*(.68+.32*Math.sin(j*2.39996))
   const dx=(c[0]+d[0])*.5-x-az*curl/length,dz=(c[2]+d[2])*.5-z+ax*curl/length
   if(width!==1){
    v[i]=[x-.5*ax,a[1],z-.5*az]
    v[i+1]=[x+.5*ax,b[1],z+.5*az]
   }
   const k=v.length
   for(const e of [2,3]){
    const w=e===2?1:-1
    v[i+e]=[x+.32*dx+w*.38*ax,a[1]+h*.54,z+.32*dz+w*.38*az]
   }
   v.push([x+dx,a[1]+h,z+dz])
   for(const index of [i,i+1,i+2,i+3,k])shape.set([x,z,h,128+(index===k?1:index<i+2?0:.54)],4*index)
   f.push([i,i+1,i+2],[i,i+2,i+3],[i+3,i+2,k])
  }
  return {mesh:{v,f:f.concat(mesh.f.slice(count*2))},shape}
 }
 // root is in world metres. The caller supplies its own contact gradient,
 // pressure and time so shadow passes use exactly the same deformation.
 const vertex=`
vec3 bendBlade(vec3 root,float t,float h,float seconds,vec2 push,float press){
 float phase=dot(root.xz,vec2(.59,.34));
 float seed=fract(52.982*fract(dot(root.xz,vec2(.06711,.00584))));
 float gust=sin(phase-seconds*1.83)+.42*sin(phase*2.31-root.z*.73-seconds*3.94);
 float flutter=sin(seconds*5.3+6.283*seed);
 vec2 breeze=vec2(.84,.45)*(.12+.12*gust)+vec2(-.04,.074)*flutter;
 vec2 lean=breeze+push*.74;
 return vec3(lean.x,-.5*press-.1*dot(breeze,breeze),lean.y)*h*t*t;
}`
 return {ribbons,vertex}
})();
