import assert from 'node:assert/strict'
import FuseEngine from '../dist/fuse-engine.mjs'
const {plantParts,plantTransition,plantPair}=FuseEngine.plants
const grow=recipe=>({recipe:{seed:1,height:4,...recipe}})
for(const form of ['mushroom','flower'])for(let variant=0;variant<5;variant++){
 const options={form,variant,seed:47}
 const a=plantParts(options)
 assert.deepEqual(a,plantParts(options))
 for(const {v,f} of a){
  assert(v.flat().every(Number.isFinite))
  assert(f.flat().every(i=>v[i]))
 }
}
assert.throws(()=>plantParts({segments:Infinity}))
assert.deepEqual(plantTransition(0),[1,0])
assert.deepEqual(plantTransition(1),[0,1])
assert(plantPair(grow,{species:'oak'},{}).alternate.length>2)
for(let j=0;j<100;j++){
 const a=plantTransition(j/100),b=plantTransition((j+1)/100)
 assert(a[0]>=b[0]&&a[1]<=b[1]&&a[0]+a[1]>0)
}
console.log('Seeded plants, tree adapter and transition passed')
