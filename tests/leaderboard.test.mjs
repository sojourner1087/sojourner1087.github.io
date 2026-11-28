import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newRun, movement, step } from '../game/simulation.mjs';
import { recordInput } from '../game/leaderboard.mjs';
import { insertScore, normalizeInitials, qualifies, replayDigest, verifyReplay } from '../functions/replay.mjs';

test('the server reproduces a terminal browser run from its seed and control changes', () => {
  const seed = 123;
  const run = newRun(seed);
  const changes = [];
  while (!run.end) {
    const controls = movement(0, 0, run.tick < 500);
    recordInput(changes, run.tick, controls);
    step(run, controls);
  }
  assert.deepEqual(changes, [[0, 0, 0, 1], [500, 0, 0, 0]]);
  assert(run.score > 0);
  assert.match(replayDigest(run.tick, changes), /^[a-f0-9]{64}$/);
  assert.deepEqual(verifyReplay(seed, run.tick, changes), { score: run.score, end: run.end });
  assert.throws(() => verifyReplay(seed, run.tick - 1, changes), /does not end/);
  assert.throws(() => verifyReplay(seed, run.tick + 1, changes), /does not end/);
});

test('replay validation rejects duplicate or impossible inputs and oversized runs', () => {
  assert.throws(() => replayDigest(17281, []), /length/);
  for (const changes of [
    [[1, 0, 0, 0], [1, 0, 0, 1]], [[-1, 0, 0, 1]], [[1, 127, 127, 0]],
    [[1, 0.5, 0, 0]], [[10, 0, 0, 1]], [[1, 0, 0, true]]
  ]) assert.throws(() => replayDigest(10, changes), /input/);
});

test('ranking keeps ten entries and puts earlier equal scores first', () => {
  const rows = [{ initials: 'OLD', score: 150 }, { initials: 'LOW', score: 100 }];
  assert.deepEqual(insertScore(rows, { initials: 'NEW', score: 150 }), {
    rank: 2,
    rows: [{ initials: 'OLD', score: 150 }, { initials: 'NEW', score: 150 }, { initials: 'LOW', score: 100 }]
  });
  const full = Array.from({ length: 10 }, (_, i) => ({ initials: 'ABC', score: 200 - i }));
  assert.equal(qualifies(191, full), false);
  assert.equal(qualifies(192, full), true);
  assert.equal(insertScore(full, { initials: 'NEW', score: 192 }).rows.length, 10);
});

test('initials normalize to one to three uppercase letters', () => {
  assert.equal(normalizeInitials(' ma '), 'MA');
  for (const invalid of ['', 'FOUR', 'X1', 'É', null]) {
    assert.throws(() => normalizeInitials(invalid), /one to three letters/);
  }
});
