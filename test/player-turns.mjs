import assert from 'node:assert/strict';
import F from '../dist/fuse-engine.mjs';
const setup = { room: 'round-one', players: 2, actions: ['roll'] };
const game = F.playerTurns(setup);
assert.throws(() => F.playerTurns({ ...setup, players: 5 }));
assert.equal(game.join('host', 0), true);
assert.equal(game.join('host', 1), false);
assert.equal(game.join('second', 0), false);
assert.equal(game.join('second', 1), true);
const offer = game.invite(1), request = { room: offer.room, revision: offer.revision, action: 'roll' };
offer.turn = 0; offer.present.fill(false);
assert.deepEqual(game.show().present, [true, true]);
for (const bad of [null, [], {}, { score: 1 }, { player: 1 }, { action: 'win' }, { room: 'round-two' }, { revision: '3' }]) {
  assert.equal(game.take('second', bad && Object.keys(bad).length ? { ...request, ...bad } : bad), null);
}
assert.equal(game.take('host', request), null);
assert.equal(game.leave('second'), true);
assert.equal(game.show().open, false);
assert.equal(game.join('replacement', 1), true);
assert.equal(game.take('replacement', request), null);
request.revision = game.show().revision;
assert.equal(game.take('second', request), null);
assert.deepEqual(game.take('replacement', request), { player: 1, action: 'roll' });
assert.equal(game.take('replacement', request), null);
game.invite(1);
assert.equal(game.take('replacement', request), null);
console.log('PASS seats, replacement, stale inputs, replay, wrong room, invalid actions and host-only state');
