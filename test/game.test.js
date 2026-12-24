import test from 'node:test';
import assert from 'node:assert/strict';
import { replay, points, bucketOf, openOver, overs } from '../src/game.js';
import { ask } from '../src/ai.js';

test('wides add runs but not legal balls', () => {
  const s = replay([{ runs: 1, extra: 'wide' }, { runs: 4 }]);
  assert.equal(s.runs, 5);
  assert.equal(overs(s.legal), '0.1');
});
test('buckets and points', () => {
  assert.equal(bucketOf(11), '11+');
  assert.equal(points('6-10', '6-10'), 10);
  assert.equal(points('0-5', '6-10'), 3);
  assert.equal(points('0-5', '11+'), 0);
});
test('only the next over is open', () => {
  assert.deepEqual(openOver({ game: 1, innings: 1, over: 3 }), { game: 1, innings: 1, over: 4 });
  assert.deepEqual(openOver({ game: 1, innings: 2, over: 9, end: true }), { game: 2, innings: 1, over: 1 });
});
test('ask refuses what data cannot answer', async () => {
  delete process.env.LLM_KEY;
  assert.match(await ask('Will it rain?', []), /can't answer/);
});
