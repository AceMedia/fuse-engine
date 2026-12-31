import assert from 'node:assert/strict';
import F from '../dist/fuse-engine.mjs';
let time = 0;
const seats = [{ peer: 'a', object: 'first' }, { peer: 'b', object: 'second' }];
const inputs = F.playerInputs({ room: 'match', seats, now: () => time });
assert.throws(() => F.playerInputs({ room: 'match', seats: [seats[0], seats[0]] }));
const move = { room: 'match', n: 1, x: 1, y: 1, bits: 1 };
for (const bad of [{ n: 0 }, { x: Infinity }, { x: 2 }, { y: NaN }, { bits: 16 }, { bits: .5 }, { score: 50 }, { object: 'second' }, { room: 'old' }]) {
  assert.equal(inputs.take('a', { ...move, ...bad }), false);
}
assert.equal(inputs.take('unknown', move), false);
assert.ok(inputs.take('a', move)); assert.equal(inputs.take('a', move), false);
const a = inputs.forObject('first'), b = inputs.forObject('second');
assert.ok(Math.abs(a.axis('horizontal') - Math.SQRT1_2) < 1e-9);
assert.equal(b.axis('vertical'), 0); assert.equal(b.action('jump').down, false);
assert.ok(inputs.take('a', { ...move, n: 2, bits: 0 }));
assert.ok(a.tapped('jump')); assert.equal(a.action('jump').down, false);
inputs.endStep(); assert.equal(a.tapped('jump'), false);
time = 350; inputs.beginStep(); assert.equal(a.axis('horizontal'), 0);
assert.equal(inputs.take('a', move), false);
assert.ok(inputs.take('b', move)); inputs.leave('b');
assert.equal(b.axis('horizontal'), 0); assert.equal(inputs.take('b', { ...move, n: 2 }), false);
console.log('PASS object ownership, normalised movement, short taps, stale frames, timeout and departure');
