// A tube driven by a moving backbone. Keep the same number of corners as the path grows.
// Points are [x,y,z,radius] in mesh space. Each extra ring folds into the tip.
FuseEngine.flexTube = function flexTube(rings, sides = 12) {
  if (!Number.isInteger(rings) || rings < 2 || rings > 1024 || !Number.isInteger(sides) || sides < 3 || sides > 64) throw new RangeError('Invalid tube resolution');
  const positions = new Float32Array((rings - 1) * sides * 18), normals = new Float32Array(positions.length);
  const rows = new Float32Array(rings * sides * 6);
  const cs = Array.from({length:sides}, (_,j) => [Math.cos(j*2*Math.PI/sides),Math.sin(j*2*Math.PI/sides)]);
  const unit = (x,y,z) => { const n=Math.hypot(x,y,z); return n>1e-8 ? [x/n,y/n,z/n] : null; };
  const cross = ([x,y,z],[a,b,c]) => unit(y*c-z*b,z*a-x*c,x*b-y*a);
  function update(path) {
    if (!Array.isArray(path) || path.length < 2 || path.length > rings || path.some(p=>!p || p.length!==4 || !p.every(Number.isFinite) || p[3]<0)) throw new TypeError('Expected a list of points with radii');
    let right=[1,0,0], tangent=[0,0,1];
    for(let i=0;i<rings;i++){
      const n=Math.min(i,path.length-1), p=path[n], a=path[Math.max(0,n-1)], b=path[Math.min(n+1,path.length-1)];
      tangent=unit(b[0]-a[0],b[1]-a[1],b[2]-a[2]) || tangent;
      const up=cross(tangent,right) || cross(tangent,[0,1,0]) || cross(tangent,[0,0,1]);
      right=cross(up,tangent);
      for(let j=0;j<sides;j++){
        const at=(i*sides+j)*6;
        for(let k=0;k<3;k++){
          const normal=right[k]*cs[j][0]+up[k]*cs[j][1];
          rows[at+k]=p[k]+normal*p[3]; rows[at+3+k]=normal;
        }
      }
    }
    let offset=0;
    function emit(i){for(let k=0;k<3;k++){positions[offset]=rows[i*6+k]; normals[offset++]=rows[i*6+3+k];}}
    for(let i=0;i<rings-1;i++)for(let j=0;j<sides;j++){
      const a=i*sides+j,b=i*sides+(j+1)%sides;
      emit(a);emit(b);emit(b+sides);emit(a);emit(b+sides);emit(a+sides);
    }
    return {positions,normals};
  }
  return {update};
};
