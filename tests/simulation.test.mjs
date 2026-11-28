import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELD, STATIONS, movement, multiplier, newRun, step } from '../game/simulation.mjs';

const ticks = (run, count, input) => {
  for (let i = 0; i < count; i++) step(run, input);
};

test('normalized diagonals and flight band constraints hold at all four corners', () => {
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const run = newRun(123), input = movement(x, y, false);
    assert(Math.hypot(input.x, input.y) <= 127);
    ticks(run, 90, input);
    assert.equal(run.x, x < 0 ? FIELD.radius : FIELD.width - FIELD.radius);
    assert.equal(run.y, y < 0 ? FIELD.ceiling + FIELD.radius : FIELD.height - FIELD.radius);
  }
});

test('the shared gun fires on the first tick and then exactly six times per second', () => {
  const run = newRun(123), shotTicks = [];
  for (let i = 0; i < 600; i++) {
    step(run, movement(0, 0, true));
    if (run.events.some(e => e.kind === 'fire')) shotTicks.push(i);
  }
  assert.deepEqual(shotTicks, Array.from({ length: 60 }, (_, i) => i * 10));
});

test('a station clear keeps score and lives but resets position, cooldown and combo', () => {
  const run = newRun(123);
  run.score = 100; run.lives = 2; run.chain = 3;
  run.wave = 1439;
  step(run, movement(-1, 0, true));
  assert.equal(run.station, 1);
  assert.equal(run.interlude, 120);
  assert.equal(run.lives, 2);
  assert.equal(run.score, 600);
  assert.equal(run.chain, 0);
  assert.equal(run.x, 180);
  ticks(run, 120, movement(1, 1, true));
  assert.equal(run.wave, 0);
  assert.equal(run.shots.length, 0);
  step(run, movement(1, 0, true));
  assert.equal(run.shots.length, 1);
});

test('the escort leads to a real 30 HP boss, with both a clear and a timeout', () => {
  const defeated = newRun(123);
  defeated.station = 4; defeated.wave = 1199;
  step(defeated);
  assert.equal(defeated.boss.hp, 30);
  for (let i = 0; i < 1700 && defeated.station === 4 && !defeated.end; i++) {
    step(defeated, movement((defeated.boss.x - defeated.x) / 4, 0, true));
  }
  assert.equal(defeated.station, 5);
  assert.equal(defeated.score, 2500);

  const missed = newRun(123);
  missed.station = 4; missed.wave = 1199;
  step(missed);
  missed.wave = 3599;
  step(missed);
  assert.equal(missed.end, 'Gate closed');
});

test('a hit consumes one life, clears fire and resets the chain', () => {
  const run = newRun(123);
  run.chain = 4; run.lastKill = 0;
  const bolt = { kind: 'bolt', x: 180, y: 576, radius: 3, vx: 0, vy: 0, delay: 0, age: 0, life: 100 };
  run.threats.push({ ...bolt }, { ...bolt });
  step(run);
  assert.equal(run.lives, 2);
  assert.equal(run.shield, 120);
  assert.equal(run.threats.length, 0);
  assert.equal(run.chain, 0);
  run.threats.push({ ...bolt });
  step(run);
  assert.equal(run.lives, 2);
  assert.deepEqual([1, 4, 7, 10, 22].map(multiplier), [1, 2, 3, 4, 4]);
});

test('the final station delivers the mail and awards its clear bonus', () => {
  const run = newRun(123);
  run.station = STATIONS.length - 1;
  run.wave = STATIONS.at(-1).seconds * 60 - 1;
  step(run);
  assert.equal(run.end, 'Mail delivered');
  assert.equal(run.score, 500);
  step(run);
  assert.equal(run.score, 500);
});

test('seeded stages keep stable results and entity caps', () => {
  const first = newRun(42), second = newRun(42);
  first.station = second.station = 7;
  for (let i = 0; i < 2400 && !first.end; i++) {
    const input = movement(i % 180 < 90 ? -1 : 1, 0, true);
    step(first, input); step(second, input);
    assert(first.threats.filter(e => e.kind === 'bolt').length <= 12);
    assert(first.threats.filter(e => ['nova','well','rock'].includes(e.kind)).length <= 2);
    assert(first.threats.filter(e => ['scout','flanker'].includes(e.kind)).length <= 6);
  }
  assert.deepEqual(first, second);
});

test('a black hole is telegraphed from above, absorbs passing bolts and exits at the bottom', () => {
  const run = newRun(123);
  run.station = 2; run.wave = 13 * 60 - 1;
  step(run);
  const well = run.threats.find(e => e.kind === 'well');
  assert(well);
  assert.equal(well.y, -well.radius);
  ticks(run, 119);
  assert.equal(well.delay, 0);
  assert.equal(well.y, -well.radius);
  ticks(run, 30);
  assert.equal(well.y, 69);
  run.shots.push({ x: well.x, y: well.y + well.vy + 8 });
  const hostileBolt = { kind: 'bolt', x: well.x, y: well.y + well.vy, radius: 3,
    vx: 0, vy: 0, delay: 0, age: 1, life: 100 };
  run.threats.push(hostileBolt);
  step(run);
  assert.equal(run.shots.length, 0);
  assert(!run.threats.includes(hostileBolt));

  run.x = well.x < 180 ? 352 : 8;
  ticks(run, well.life - well.age);
  assert(well.y - well.radius >= FIELD.height);
  assert(!run.threats.includes(well));
  assert.equal(run.lives, 3);
});

function rockImpact(run, rock, offset) {
  run.shots.push({ x: rock.x + rock.vx + offset, y: rock.y + rock.vy + 8 });
  step(run);
}

test('a laser damages an asteroid and nudges it away from the side struck', () => {
  for (const offset of [-12, 0, 12]) {
    const run = newRun(123);
    run.x = 352;
    const rock = { kind: 'rock', x: 150, y: 250, radius: 14,
      vx: 0.18, vy: 2.12, delay: 0, age: 0, life: 200, hp: 3 };
    run.threats.push(rock);
    rockImpact(run, rock, offset);
    assert.equal(rock.hp, 2);
    assert.equal(rock.vy, 2.12);
    assert.equal(Math.sign(rock.vx - 0.18), Math.sign(0 - offset));
    assert(Math.abs(rock.vx) <= 0.6);
    const x = rock.x;
    step(run);
    assert.equal(rock.x, x + rock.vx);

    rockImpact(run, rock, offset);
    rockImpact(run, rock, offset);
    assert(!run.threats.includes(rock));
    assert.equal(run.score, 50);
  }
});

test('an asteroid hit still deals damage when deflection would cross a reserved escape route', () => {
  const run = newRun(123);
  run.route = { start: 0, from: 180, to: 180, y: 576, until: 150 };
  const rock = { kind: 'rock', x: 145, y: 390, radius: 14,
    vx: 0, vy: 2, delay: 0, age: 0, life: 160, hp: 3 };
  run.threats.push(rock);
  rockImpact(run, rock, -14);
  assert.equal(rock.hp, 2);
  assert.equal(rock.vx, 0);
  assert.equal(run.events[0].kind, 'rock-hit');
});

test('an overlapping black hole and supernova leave a shared reachable opening', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const run = newRun(seed);
    run.station = 7; run.wave = 7 * 60 - 1;
    step(run);
    const well = run.threats.find(e => e.kind === 'well');
    assert(well);
    ticks(run, 120);
    const nova = run.threats.find(e => e.kind === 'nova');
    assert(nova);
    assert.equal(nova.delay, 143);
    const target = run.route.to;
    assert(Math.abs(target - nova.x) + FIELD.radius <= nova.gap / 2);
    assert(Math.abs(target - well.x) > well.radius + FIELD.radius);
    ticks(run, 15);
    let passedDuringPulse = false;
    for (let i = 0; i < 300; i++) {
      step(run, movement((target - run.x) / 4, 0, false));
      if (!nova.delay && nova.age < nova.life && Math.abs(well.y - run.y) <= well.radius) {
        passedDuringPulse = true;
      }
    }
    assert(passedDuringPulse);
    assert.equal(run.lives, 3);
  }
});

test('traffic near an interior position cannot suppress the finale’s second black hole', () => {
  const run = newRun(1);
  Object.assign(run, { station: 7, x: 80, y: 560 });
  ticks(run, 23 * 60);
  assert.equal(run.lives, 3);
  const well = run.threats.find(e => e.kind === 'well');
  const pending = run.threats.find(e => e.kind === 'nova');
  assert(well, 'the second black hole starts its warning at 23 seconds');
  assert.equal(well.delay, 119);
  assert.equal(pending?.delay, 263);
  const lane = well.x;
  ticks(run, 120);
  const nova = run.threats.find(e => e.kind === 'nova');
  assert.equal(nova?.delay, 143);
  assert(run.threats.includes(well));
  assert.equal(well.x, lane);

  const { to, wait } = run.route;
  const lives = run.lives;
  const duration = nova.delay + nova.life;
  ticks(run, wait);
  for (let i = wait; i < duration; i++) step(run, movement((to - run.x) / 4, 0, false));
  assert(!run.threats.includes(nova));
  assert.equal(run.lives, lives);
});

test('both late stations announce their novas on time even when a pilot hugs either wall', () => {
  for (const station of [6, 7]) {
    for (const direction of [-1, 1]) {
      for (const fire of [false, true]) {
        const run = newRun(123);
        Object.assign(run, { station, x: direction < 0 ? 8 : 352 });
        const pulses = [];
        while (run.station === station && !run.end) {
          step(run, movement(direction, 0, fire));
          const nova = run.threats.find(e => e.kind === 'nova' && e.delay === 143);
          if (!nova) continue;
          pulses.push({ tick: run.wave, x: nova.x, gap: nova.gap });
          if (station === 7) assert(run.threats.some(e => e.kind === 'well'));
        }
        assert.deepEqual(pulses.map(pulse => pulse.tick), STATIONS[station].novas.map(seconds => seconds * 60));
        assert(run.lives < 3);
        if (station === 7) {
          const [first, second] = pulses;
          assert(first.gap > second.gap);
          assert(Math.abs(first.x - second.x) > (first.gap + second.gap) / 2);
        }
      }
    }
  }
});

test('a pilot can wait for each late nova warning and then follow the crossing without firing', () => {
  for (const station of [6, 7]) {
    for (const startX of [8, 352]) {
      for (const startY of [520, 632]) {
        for (const seed of [1, 42, 123, 456]) {
          const run = newRun(seed);
          Object.assign(run, { station, x: startX, y: startY });
          let crossing;
          let escaped = 0;
          while (run.station === station && !run.end) {
            let x = startX < 180 ? -1 : 1;
            if (crossing) {
              x = run.tick < crossing.moveAt ? 0 : (crossing.to - run.x) / 4;
            }
            step(run, movement(x, 0, false));
            const nova = run.threats.find(e => e.kind === 'nova' && e.delay === 143);
            if (nova) {
              crossing = { nova, to: run.route.to, moveAt: run.tick + run.route.wait, lives: run.lives };
            }
            if (crossing && !run.threats.includes(crossing.nova)) {
              assert.equal(run.lives, crossing.lives, `station ${station}, seed ${seed}`);
              crossing = undefined;
              escaped++;
            }
          }
          assert.equal(escaped, 2);
          assert(run.station > station || run.end === 'Mail delivered');
        }
      }
    }
  }
});
