// Optional stress test. The ordinary suite exercises a smaller seed set.
import assert from 'node:assert/strict';
import { movement, newRun, STATIONS, step } from '../game/simulation.mjs';

const seeds = Number(process.argv[2] || 1000);
assert(Number.isSafeInteger(seeds) && seeds > 0, 'Expected a positive seed count');
let runs = 0;

function checkStation(circuit, station, x, y, seed) {
  const s = Object.assign(newRun(Math.imul(seed, 2654435761)), { circuit, station, x, y });
  const spec = STATIONS[station];
  const context = () => JSON.stringify({ circuit, station:station+1, seed, x, y, wave:s.wave });
  while (s.station === station && !s.end) {
    const r = s.route;
    const target = r && s.tick >= r.start + r.wait ? r.to : s.x;
    step(s, movement((target-s.x)/4, 0, false));
    if (s.lives !== 3 || s.events.some(e => e.kind === 'saved')) assert.fail('Expected a damage-free crossing ' + context());
    let drones = 0, bolts = 0, hazards = 0;
    for (const e of s.threats) {
      if (e.kind === 'scout' || e.kind === 'flanker') drones++;
      else if (e.kind === 'bolt') bolts++;
      else hazards++;
    }
    if (bolts > 12 || drones > 6 || hazards > 2) assert.fail('Entity cap exceeded ' + context());
    const seconds = s.wave/60;
    if (s.wave && Number.isInteger(seconds*4)) {
      const warned = (kind, delay) => s.threats.some(e => e.kind === kind && e.delay === delay);
      if ((spec.novas?.includes(seconds) && !warned('nova',143)) ||
          (spec.wells?.includes(seconds) && !warned('well',119)) ||
          (spec.storms?.includes(seconds) && !warned('storm',98)) ||
          (spec.debris === seconds && !s.debris)) {
        assert.fail('Missing scheduled encounter ' + context());
      }
    }
  }
  assert.equal(s.end,'',context());
  runs++;
}

for (const circuit of [1,2,3,4]) {
  for (const station of [3,6,7]) {
    for (const x of [8,352]) for (const y of [520,632]) {
      for (let seed = 1; seed <= seeds; seed++) checkStation(circuit, station, x, y, seed);
    }
  }
  console.log('Tier', circuit, 'passed.', runs, 'station runs checked.');
}
