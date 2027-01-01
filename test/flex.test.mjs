import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const lib={}
Function('FuseEngine',readFileSync(new URL('../src/98-flex.js',import.meta.url),'utf8'))(lib)
const tube=lib.flexTube(5,8)
for(const points of [[[0,0,0,1],[0,0,2,0]],[[0,0,0,.3],[1,0,0,.5],[1,0,0,.5],[1,1,0,.4],[1,1,1,0]]]){
 const {positions,normals}=tube.update(points)
 assert.equal(positions.length,4*8*18)
 assert(positions.every(Number.isFinite))
 for(let i=0;i<normals.length;i+=3)assert(Math.abs(Math.hypot(...normals.slice(i,i+3))-1)<1e-5)
 assert.deepEqual(Array.from(positions.slice(-3)),points.at(-1).slice(0,3))
}
assert.throws(()=>tube.update([[0,0,0,1],[0,NaN,0,0]]))
