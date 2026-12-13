import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newRun, movement, step } from '../game/simulation.mjs';
import { recordInput, rankedFlight } from '../game/leaderboard.mjs';
import { MAX_SEGMENT_TICKS, insertScore, normalizeInitials, qualifies, replayDigest, verifyReplay } from '../functions/replay.mjs';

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
  assert.throws(() => replayDigest(MAX_SEGMENT_TICKS+1, []), /length/);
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

test('a long ranked run checkpoints, retries a lost acknowledgment and finishes from server state', async () => {
  const run=newRun(1), seed=run.seed;
  let checkpoint, first, attempts=0;
  const flight=rankedFlight({runId:'test',token:'private',seed},async (action,payload)=>{
    const {terminalTick,changes,circuit}=payload;
    assert.equal(payload.score,undefined);
    assert.equal(payload.checkpoint,undefined);
    const digest=replayDigest(terminalTick,changes);
    if(action==='checkpoint') {
      assert.equal(circuit,1);
      attempts++;
      if(!checkpoint) {
        checkpoint=verifyReplay(seed,terminalTick,changes,null,true);
        assert.equal(checkpoint.circuit,2);
        first=digest;
        assert.throws(()=>verifyReplay(seed,terminalTick,changes),/does not end/);
        assert.throws(()=>verifyReplay(seed,terminalTick-1,changes,null,true),/does not end/);
        throw new Error('Lost acknowledgment');
      }
      assert.equal(digest,first);
      return {status:'advanced',circuit:2};
    }
    assert.equal(action,'finish');
    assert.equal(circuit,2);
    assert(checkpoint);
    assert.equal(checkpoint.tick+terminalTick,run.tick);
    assert.throws(()=>verifyReplay(seed,terminalTick,changes,checkpoint,true),/does not end/);
    return verifyReplay(seed,terminalTick,changes,checkpoint);
  });
  while(!run.end && run.circuit<=2) {
    const before=run.circuit;
    const target=run.boss?.targetX ?? (run.route&&run.tick>=run.route.start+run.route.wait?run.route.to:run.x);
    const input=movement((target-run.x)/4,0,true);
    flight.record(run.tick,input);
    step(run,input);
    if(run.circuit!==before) {
      flight.advance(run);
      await new Promise(resolve=>setImmediate(resolve));
    }
  }
  assert.equal(run.circuit,2);
  assert.ok(run.tick>MAX_SEGMENT_TICKS);
  assert.equal(run.end,'Skiff lost');
  assert.deepEqual(await flight.finish(run),{score:run.score,end:run.end});
  assert.equal(attempts,2);
});

test('a new circuit starts its own input stream and keeps the ranked payload under 512 KiB', () => {
  const dense=Array.from({length:MAX_SEGMENT_TICKS},(_,i)=>[i,-89,-90,i%2]);
  assert.match(replayDigest(MAX_SEGMENT_TICKS,dense),/^[a-f0-9]{64}$/);
  assert.ok(Buffer.byteLength(JSON.stringify({action:'checkpoint',changes:dense}))+512<512*1024);
});

// Follow the announced route outside the boss room. Approach a lit tray
// along a straight path that avoids the closest incoming bolts.
function pilot(run) {
  const boss = run.boss;
  if (!boss) {
    const route = run.route;
    const target = route && run.tick >= route.start + route.wait ? route.to : run.x;
    return movement((target-run.x)/4, 0, true);
  }
  let best = Infinity, destination = run.x;
  for (let to = 8; to <= 352; to += 4) {
    let cost = Math.abs(to-(boss.destination+boss.tray)) + .03*Math.abs(to-run.x);
    if (cost >= best) continue;
    for (const bolt of run.threats) {
      const mid = (run.y-bolt.y)/bolt.vy + bolt.delay;
      if (mid < -8 || mid > 40) continue;
      for (let dt = Math.max(1, Math.floor(mid)-6); dt <= mid+6; dt++) {
        const dx = run.x + Math.sign(to-run.x)*Math.min(4*dt,Math.abs(to-run.x)) - bolt.x - (dt-bolt.delay)*bolt.vx;
        const dy = run.y - bolt.y - (dt-bolt.delay)*bolt.vy;
        if (dx*dx + dy*dy < 15*15) {
          cost += 10000/(1+dt);
          break;
        }
      }
    }
    if (cost < best) { destination = to; best = cost; }
  }
  return movement((destination-run.x)/4, 0, true);
}

test('five complete circuits and a sixth-circuit loss replay in order with identical results', async () => {
  for (const seed of [22,1,1234,334]) {
    const run = newRun(seed);
    let checkpoint = null;
    const flight = rankedFlight({seed}, async (action, payload) => {
      const { circuit, terminalTick, changes } = payload;
      replayDigest(terminalTick, changes);
      assert.equal(circuit, checkpoint?.circuit ?? 1);
      if (action === 'checkpoint') {
        checkpoint = verifyReplay(seed, terminalTick, changes, checkpoint, true);
        for (const key of ['circuit','score','tick','seed','lives','seal','express','double']) {
          assert.equal(checkpoint[key], run[key], key);
        }
        return { status:'advanced', circuit:circuit+1 };
      }
      return verifyReplay(seed, terminalTick, changes, checkpoint);
    });
    while (!run.end) {
      const previous = run.circuit;
      const input = run.circuit > 5 ? movement(0,0,false) : pilot(run);
      flight.record(run.tick,input);
      step(run,input);
      if (run.circuit !== previous) {
        flight.advance(run);
        await new Promise(resolve => setImmediate(resolve));
      }
    }
    assert.equal(run.circuit,6);
    assert.equal(run.end,'Skiff lost');
    assert.deepEqual(await flight.finish(run),{score:run.score,end:run.end});
  }
});
