import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = name => readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8');
const { checkWorld, worldId, worldPicture, worldTables, cloudsOf, cloudKernel, clamp, mix3 } = Function(
  source('10-math') + '\n' + source('65-light') + '\nreturn { checkWorld, worldId, worldPicture, worldTables, cloudsOf, cloudKernel, clamp, mix3 };'
)();
const world = { type: 'clouds', cover: .6, storm: .15, night: .1, sun: [.4,.8,.2] };
const mist = { height: 11, radius: 384, density: .0032, colour: [.6, .8, .95], seconds: 800 };
checkWorld({ ...world, mist });
assert.equal(worldId(world), worldId({ ...world, mist }));
for (const change of [{height: -1}, {radius: 2001}, {density: .6}, {seconds: Infinity}, {colour: [1, 2]}, {colour: [0, NaN, 0]}])
  assert.throws(() => checkWorld({ ...world, mist: { ...mist, ...change } }), /Mist/);
assert.equal(worldId(world), worldId({ ...world, skyDip: 0 }));
for (const [key, max] of [['skyDip', 45], ['shafts', 1], ['shadowRadius', 200]]) {
  for (const value of [-1, max + 1, NaN, Infinity]) assert.throws(() => checkWorld({ ...world, [key]: value }), /degrees|shafts|radius/);
  checkWorld({ ...world, [key]: max });
}
const dipped = { ...world, skyDip: 22 };
assert.notEqual(worldId(world), worldId(dipped));
const p = worldPicture(dipped), t = worldTables(p);
const worker = Function('return (' + cloudKernel + ')(' + clamp + ',' + mix3 + ')')();
const prepared = worker.cloudPicture(cloudsOf(dipped)), lighting = worker.worldTables(prepared);
assert.deepEqual(prepared.a, p.a);
assert.deepEqual(lighting.T, t.T);
assert.deepEqual(lighting.SH, t.SH);
assert.notDeepEqual(worldPicture(world).a.subarray(1024 * 256 * 4, 1024 * 257 * 4), p.a.subarray(1024 * 256 * 4, 1024 * 257 * 4));
console.log('Sky, horizon and worker lighting agree');
