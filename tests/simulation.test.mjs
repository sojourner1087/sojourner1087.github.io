import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_HP, CIRCUIT_PAUSE, FIELD, STATIONS, circuitInfo, movement, multiplier, newRun, step } from '../game/simulation.mjs';

const ticks = (run, count, input) => {
  for (let i = 0; i < count; i++) step(run, input);
};

function followRoute(s,fire=false) {
  const route=s.route;
  const x=route && s.tick>=route.start+route.wait ? route.to : s.x;
  return movement((x-s.x)/4,0,fire);
}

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

test('the escort leads to a 50 HP boss with three readable phases, a clear and a timeout', () => {
  const defeated = newRun(123);
  defeated.station = 4; defeated.wave = 1199;
  step(defeated);
  assert.equal(defeated.boss.hp, 50);
  assert.equal(BOSS_HP,50);
  const phases = new Set(), trays = new Set();
  for (let i = 0; i < 2400 && defeated.station === 4 && !defeated.end; i++) {
    const b=defeated.boss;
    phases.add(b.phase);
    if(b.open) trays.add(b.tray);
    step(defeated, movement((b.targetX - defeated.x) / 4, 0, true));
  }
  assert.deepEqual([...phases],[1,2,3]);
  assert.deepEqual([...trays].sort((a,b)=>a-b),[-48,0,48]);
  assert.ok(defeated.tick>=25*60 && defeated.tick<=35*60);
  assert.equal(defeated.station, 5);
  assert.equal(defeated.score, 2500);

  const missed = newRun(123);
  missed.station = 4; missed.wave = 1199;
  step(missed);
  missed.shots.push({x:missed.boss.targetX,y:missed.boss.targetY+8});
  step(missed);
  assert.equal(missed.boss.hp,50);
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

test('endless dispatch carries the inventory and score and caps speed in Singularity', () => {
  const run = newRun(123);
  run.seal=true;
  run.lives=2;
  const names=[], speeds=[];
  for(let i=0;i<7;i++) {
    names.push(circuitInfo(run).name);
    speeds.push(circuitInfo(run).speed);
    run.station=7;
    run.wave=STATIONS.at(-1).seconds*60-1;
    step(run);
    assert.equal(run.end,'');
    assert.equal(run.circuit,i+2);
    assert.equal(run.station,0);
    assert.equal(run.score,500*(i+1));
    assert.equal(run.lives,2);
    assert.equal(run.seal,true);
    assert.equal(run.interlude,CIRCUIT_PAUSE);
    ticks(run,CIRCUIT_PAUSE,movement(1,0,true));
    assert.equal(run.wave,0);
    assert.equal(run.shots.length,0);
  }
  assert.deepEqual(names.slice(0,4),['Deep Space','Dark Matter','Event Horizon','Singularity']);
  assert.deepEqual(speeds,[1,1.2,1.35,1.45,1.45,1.45,1.45]);
});

test('seeded stages keep stable results and entity caps', () => {
  const first = newRun(42), second = newRun(42);
  first.station = second.station = 7;
  for (let i = 0; i < 2400 && !first.end; i++) {
    const input = followRoute(first,true);
    step(first, input); step(second, input);
    assert(first.threats.filter(e => e.kind === 'bolt').length <= 12);
    assert(first.threats.filter(e => ['nova','well','rock','storm'].includes(e.kind)).length <= 2);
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
  for (let i=0;i<23*60;i++) step(run,followRoute(run));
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

test('each warning reaches both walls, each follow-up requires a crossing and paired wells stay visible', () => {
  for(const station of [6,7]) for(const x of [8,352]) for(const fire of [true,false]) {
    const run=newRun(123);
    Object.assign(run,{station,x});
    const pulses=[];
    // Reset at the wall for each announcement. Ordinary attackers can
    // destroy a parked ship before later warnings arrive in a full run.
    for(const seconds of STATIONS[station].novas) {
      run.x=x; run.wave=seconds*60-(station===7 && pulses.length%2===0 ? 121:1);
      run.threats=[]; run.route=null; run.shots=[];
      const duration=seconds*60-run.wave;
      ticks(run,duration,movement(x===8?-1:1,0,fire));
      const nova=run.threats.find(e=>e.kind==='nova');
      assert.equal(nova?.delay,143);
      if(station===7 && pulses.length%2===0) assert(run.threats.some(e=>e.kind==='well'));
      if(nova.follow) assert.ok(Math.abs(nova.x-pulses.at(-1).x)>=125);
      pulses.push(nova);
    }
    assert.equal(pulses.length,4);
    if(station===7) {
      assert.ok(pulses[0].gap>pulses[2].gap);
      assert.ok(Math.abs(pulses[0].x-pulses[2].x)>(pulses[0].gap+pulses[2].gap)/2);
    }
  }
});

test('a pilot can wait for every late warning and follow the crossing without firing at all tiers', () => {
  for(const station of [6,7]) for(const circuit of [1,2,3,4]) {
    for(const x of [8,352]) for(const y of [520,632]) for(const seed of [1,42,123,456]) {
      const run=Object.assign(newRun(seed),{station,circuit,x,y});
      const pulses=[];
      while(run.station===station && !run.end) {
        step(run,followRoute(run));
        const nova=run.threats.find(e=>e.kind==='nova' && e.delay===143);
        if(nova) {
          assert.ok(Math.abs(run.route.to-nova.x)+FIELD.radius<=nova.gap/2);
          pulses.push(run.wave/60);
        }
        assert.equal(run.lives,3,'lost escape at '+[station,circuit,x,y,seed,run.wave].join('/'));
      }
      assert.deepEqual(pulses,STATIONS[station].novas);
      assert.equal(run.end,'');
    }
  }
});

test('no idle center or wall survives Outbox and the opening aim stays locked', () => {
  for(const x of [-1,0,1]) for(const fire of [true,false]) {
    const run=newRun(5);
    let first=0;
    while(!run.end && run.station===0) {
      step(run,movement(x,0,fire));
      if(!first && run.lives<3) first=run.tick;
    }
    assert.ok(first>=240 && first<=480);
    assert.equal(run.end,'Skiff lost');
  }
  const run=newRun(17);
  ticks(run,122);
  const shot=run.threats.find(e=>e.kind==='bolt');
  assert.equal(shot.shooter.role,'hunter');
  assert.equal(shot.delay,36);
  const {vx,vy}=shot;
  assert.ok(Math.abs(shot.x+vx*(run.y-shot.y)/vy-run.x)<.01);
  ticks(run,40,movement(1,0,false));
  assert.deepEqual([shot.vx,shot.vy],[vx,vy]);
});

test('the enemy roster actually spawns and turns, escorts cover carriers and armor strips per hit', () => {
  const roles=new Set(),turns=new Set();
  let burst=false,paired=false,blocked=false;
  for(const station of [1,3,6,7]) {
    const s=Object.assign(newRun(7),{station});
    const seen=new WeakSet();
    while(!s.end && s.station===station) {
      step(s,followRoute(s));
      const bursts=new Map();
      for(const e of s.threats) {
        if(e.role) roles.add(e.role);
        if(e.turns?.some(t=>t.at+1===e.age && t.vx===e.vx && t.vy===e.vy)) turns.add(e.role??e.kind);
        if(e.role==='escort' && s.threats.some(t=>t.role==='carrier' && t.x===e.x && e.y>t.y)) blocked=true;
        if(e.shooter?.kind==='flanker' && !seen.has(e)) {
          bursts.set(e.shooter,(bursts.get(e.shooter)??0)+1);
          seen.add(e);
        }
      }
      if([...bursts.values()].includes(3)) burst=true;
      if(s.threats.filter(e=>e.kind==='flanker').length===2) paired=true;
    }
  }
  for(const role of ['scout','hunter','diver','drifter','interceptor','escort','carrier']) assert(roles.has(role));
  for(const role of ['diver','flanker','drifter','escort']) assert(turns.has(role));
  assert(burst && paired && blocked);
  const run=Object.assign(newRun(7),{station:3});
  ticks(run,148);
  const tank=run.threats.find(e=>e.role==='interceptor');
  assert.equal(tank.hp,4);
  for(let i=3;i>=0;i--) {
    run.shots.push({x:tank.x,y:tank.y+8});
    step(run);
    assert.equal(tank.hp,i);
  }
  assert(!run.threats.includes(tank));
  assert.equal(run.score,300);
});

test('a well pulls the skiff and bends both friendly and hostile shots within a bounded range', () => {
  const s=newRun(2);
  s.x=111;
  const well={kind:'well',x:180,y:508,radius:36,age:100,life:203,delay:0,vx:0,vy:3.5};
  const bolt={kind:'bolt',x:80,y:510,radius:3,age:10,life:300,delay:0,vx:0,vy:2};
  s.threats.push(well,bolt);
  s.shots.push({x:111,y:577});
  ticks(s,8);
  assert(s.x>111 && s.x<114);
  assert(s.shots[0].x>111 && s.shots[0].x<=122);
  assert(bolt.x>80 && bolt.x<=91);
  ticks(s,50,movement(-1,0,false));
  assert.equal(s.x,8);
  assert.equal(s.lives,3);
});

test('debris comes in staggered pairs, splits only with capacity and never exceeds the hazard cap', () => {
  const s=Object.assign(newRun(22),{station:1,wave:719});
  step(s);
  assert(s.debris>0);
  const rocks=s.threats.filter(e=>e.kind==='rock');
  assert.equal(rocks.length,2);
  assert.equal(rocks[1].delay-rocks[0].delay,21);
  assert(rocks[0].radius>rocks[1].radius);
  assert.notEqual(rocks[0].vy,rocks[1].vy);
  for(const occupied of [false,true]) {
    const r=newRun(12);
    const large={kind:'rock',x:171,y:155,radius:19,hp:1,age:20,delay:0,vx:0,vy:2.4,life:250};
    r.threats.push(large);
    if(occupied) r.threats.push({...large,x:52});
    rockImpact(r,large,0);
    assert.equal(r.threats.length,occupied?1:2);
    if(!occupied) {
      assert.ok(r.threats.every(e=>e.radius===7));
      assert.ok(r.threats[0].vx*r.threats[1].vx<0);
    }
  }
});

test('a storm charges before damaging the marked column', () => {
  const s=Object.assign(newRun(1),{station:3,wave:899});
  step(s);
  const storm=s.threats.find(e=>e.kind==='storm');
  assert.equal(storm.delay,98);
  ticks(s,97);
  assert.equal(s.lives,3);
  step(s);
  assert.equal(s.lives,2);
});

test('special deliveries are temporary, respect life caps and never replace standard letter scores', () => {
  const take=(s,type,fire=false)=>{
    s.pickup={type,x:s.x,y:s.y};
    step(s,movement(0,0,fire));
    assert(s.events.some(e=>e.kind==='pickup'));
    assert.equal(s.pickup,null);
  };
  const s=newRun(5);
  take(s,'seal');
  const danger={kind:'bolt',x:180,y:576,radius:3,age:0,life:5,delay:0,vx:0,vy:0};
  s.threats.push({...danger});
  step(s);
  assert.equal(s.seal,false);
  assert.equal(s.lives,3);
  ticks(s,75);
  s.threats.push({...danger});
  step(s);
  assert.equal(s.lives,2);
  take(s,'life');
  take(s,'life');
  assert.equal(s.lives,3);
  const gun=newRun(2);
  take(gun,'express',true);
  assert.equal(gun.express,360);
  let fires=1;
  for(let i=1;i<360;i++) {
    step(gun,movement(0,0,true));
    fires+=Number(gun.events.some(e=>e.kind==='fire'));
  }
  assert.equal(fires,60);
  step(gun,movement(0,0,true));
  assert.equal(gun.express,0);
  assert.equal(gun.cooldown,10);
  const scoring=newRun(44);
  scoring.letters.push({x:180,y:576});
  take(scoring,'double');
  assert.equal(scoring.double,480);
  assert.equal(scoring.score,500);
  ticks(scoring,479);
  scoring.letters.push({x:scoring.x,y:scoring.y});
  step(scoring);
  assert.equal(scoring.double,0);
  assert.equal(scoring.score,750);

  const drops=new Set();
  for(let seed=1;seed<=64;seed++) {
    const r=Object.assign(newRun(Math.imul(seed,2654435761)),{lives:2,wave:719});
    step(r);
    assert.ok(Math.abs(r.pickup.x-180)>=68);
    drops.add(r.pickup.type);
  }
  assert.deepEqual([...drops].sort(),['double','express','life','seal']);
});
