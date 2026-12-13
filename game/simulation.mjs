// Deterministic 60 Hz rules shared by the browser and the replay function.
// Spawn intervals use ticks. Scripted encounters use seconds from station entry.
export const RULESET_VERSION = 2;
export const FIELD = Object.freeze({ width: 360, height: 640, ceiling: 512, radius: 8 });
export const STATIONS = [
  { name:'Outbox',         seconds:24, scout:92, speed:145, drop:12 },
  { name:'Loose Freight',  seconds:28, scout:86, speed:155, rock:280, debris:12, drop:16 },
  { name:'Side Door',      seconds:30, scout:82, speed:165, flank:306, wells:[5,13], drop:20 },
  { name:'Lost Property',  seconds:32, scout:78, speed:175, flank:266, rock:355, wells:[6,21], storms:[15,27], drop:11 },
  { name:'Sorting Office', seconds:60, scout:77, speed:180, flank:280, drop:12 },
  { name:'Dead Sun',       seconds:26, scout:89, speed:170, novas:[6,17], storms:[11], drop:13 },
  { name:'Crossed Wires',  seconds:34, scout:76, speed:188, flank:246, rock:324, debris:16.75, novas:[10,13.5,24,27.5], storms:[5,21], drop:20 },
  { name:'Last Delivery',  seconds:40, scout:70, speed:200, flank:220, rock:300, debris:32, wells:[7,23], novas:[9,12.5,25,28.5], storms:[17,36], drop:16 }
];
export const CIRCUITS = [
  {name:'Deep Space', speed:1}, {name:'Dark Matter', speed:1.2},
  {name:'Event Horizon', speed:1.35}, {name:'Singularity', speed:1.45}
];
export const circuitInfo = s => CIRCUITS[Math.min(s.circuit-1, CIRCUITS.length-1)];
export const POWERS = { seal:'Wax seal', express:'Express delivery', double:'Registered mail', life:'Spare parts' };
export const BOSS_HP = 50;
export const CIRCUIT_PAUSE = 240;
const columns = [56, 180, 304];
const lanes = [36, 84, 132, 180, 228, 276, 324];
const novaLanes = [60, 96, 132, 228, 264, 300];
const environmental = new Set(['rock','well','nova','storm']);
const wellRadius = 36;
const wellSpeed = 210 / 60;
const wellTiming = { warning:120, life:Math.ceil((FIELD.height+2*wellRadius)/wellSpeed) };
const novaTiming = { lead:120, warning:144, life:36 };
const reactionTicks = 15;
const rockTiming = { warning:72 };
// A well can affect at most 46 consecutive horizontal steps at a fixed height.
// The route planner also budgets for the maximum sideways bend of a bolt.
const gravityReach = 80, gravityStep = .31, bendLimit = 11;
const pullMargin = Math.ceil((2*gravityReach/wellSpeed + 1)*gravityStep);
const novaClearance = FIELD.radius + 5;
const neutral = Object.freeze({ x: 0, y: 0, fire: false });
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const multiplier = chain => Math.min(4, 1 + Math.floor(Math.max(0, chain - 1) / 3));

export function movement(x, y, fire) {
  const scale = Math.max(1, Math.hypot(x, y));
  return { x: Math.trunc(x / scale * 127), y: Math.trunc(y / scale * 127), fire };
}

export function newRun(seed) {
  return {
    seed: seed >>> 0, circuit: 1, station: 0, tick: 0, wave: 0, interlude: 0,
    x: 180, y: 576, lives: 3, score: 0, cooldown: 0, shield: 0,
    chain: 0, lastKill: -121, scouts: 0, threats: [], shots: [], letters: [],
    boss: null, route: null, firstNovaX: null, lastNovaX: null,
    debris: 0, pickup: null, seal: false, express: 0, double: 0, spareOffered: false, end: '', events: []
  };
}

function roll(s, count) {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
  return Math.floor(s.seed / 4294967296 * count);
}

function body(kind, x, y, vx, vy, radius, life, delay = 0, hp = 0) {
  return { kind, x, y, vx, vy, radius, life, delay, hp, age: 0 };
}

function blackHole(x) {
  return body('well', x, -wellRadius, 0, wellSpeed, wellRadius, wellTiming.life, wellTiming.warning);
}


// Planned turns are shared by the renderer-independent predictor and the
// actual enemy. A turn at age N affects the segment after the Nth step.
function advanceBody(e) {
  const turn = e.turns?.find(t => t.at === e.age);
  if (turn) { e.vx=turn.vx; e.vy=turn.vy; }
  e.x+=e.vx; e.y+=e.vy; e.age++;
}

function project(e, ticks) {
  const p={...e};
  while (ticks-- > 0) advanceBody(p);
  return p;
}

// Test closest approach on every straight segment between enemy turns,
// pilot reaction, arrival, and departure. A new volley may require a new
// dodge, but never invalidate a marked crossing.
function routeClear(route, threats, now, until = Infinity) {
  const offset=now-route.start, wait=route.wait ?? reactionTicks;
  const arrival=wait+Math.abs(route.to-route.from)/4;
  const playerX=t => route.from + Math.sign(route.to-route.from) *
    Math.min(Math.abs(route.to-route.from),4*Math.max(0,t+offset-wait));
  const pull=route.pull || threats.some(e=>e.kind==='well') ? pullMargin : 0;
  for(const e of threats) {
    const begin=e.delay, end=Math.min(until-now,begin+e.life-e.age);
    if(end<begin || e.kind==='flanker') continue;
    if(e.kind==='nova') {
      const dx=Math.max(Math.abs(playerX(begin)-e.x),Math.abs(playerX(end)-e.x));
      if(dx>e.gap/2-novaClearance-pull) return false;
      continue;
    }
    const clearance=e.radius+13+pull+(e.kind==='bolt' && pull ? bendLimit : 0);
    let x=e.x, y=e.kind==='storm'?route.y:e.y;
    let a=begin, vx=e.vx, vy=e.vy;
    const turns=e.turns ?? [];
    let i=0;
    while(i<turns.length && turns[i].at<e.age) i++;
    while(a<end) {
      const turn=turns[i];
      const change=turn ? begin+turn.at-e.age : Infinity;
      if(change<=a) { vx=turn.vx; vy=turn.vy; i++; continue; }
      const b=Math.min(end,change,wait-offset>a ? wait-offset : Infinity,
        arrival-offset>a ? arrival-offset : Infinity);
      const dx=x-playerX(a), dy=y-route.y;
      const ux=vx*(b-a)-(playerX(b)-playerX(a)), uy=vy*(b-a);
      const f=clamp(-(dx*ux+dy*uy)/(ux*ux+uy*uy||1),0,1);
      if((dx+f*ux)**2+(dy+f*uy)**2 <= clearance**2) return false;
      x+=vx*(b-a); y+=vy*(b-a); a=b;
    }
  }
  return true;
}

function preservesRoute(s,candidates) {
  return !s.route || s.route.until<=s.tick || routeClear(s.route,candidates,s.tick,s.route.until);
}

function findRoute(s,traffic) {
  const nova=traffic.find(e=>e.kind==='nova');
  const pull=traffic.some(e=>e.kind==='well');
  const wait=reactionTicks+(nova?Math.max(0,nova.delay-nova.warning):0);
  const candidates=[8,...lanes,352];
  if(nova) {
    const half=nova.gap/2-novaClearance-(pull?pullMargin:0);
    candidates.push(nova.x-half,nova.x,nova.x+half);
  }
  const destinations=[s.x,...candidates.sort((a,b)=>Math.abs(a-s.x)-Math.abs(b-s.x))];
  for(const to of destinations) {
    const route={from:s.x,to,y:s.y,start:s.tick,wait,pull};
    if(!routeClear(route,traffic,s.tick)) continue;
    route.until=s.tick+Math.max(...traffic.map(e=>e.delay+e.life-e.age));
    return route;
  }
  return null;
}

function admit(s,batch) {
  const crossing=s.threats.some(e=>e.kind==='nova'||e.kind==='storm');
  // A new projectile can outlive the storm that announced this crossing.
  // Check its entire path, including the seconds after the warning expires.
  if(crossing && s.route && !routeClear(s.route,batch,s.tick)) return false;
  const route=findRoute(s,[...s.threats,...batch]);
  if(!route) return false;
  if(!crossing || !s.route) s.route=route;
  else s.route.until=Math.max(s.route.until,route.until);
  s.threats.push(...batch);
  return true;
}
// Paired wells announce two seconds before their nova. Re-solve when
// brackets appear, keeping the original well and any compatible traffic.
function reserveNova(s,slot,lead=0,paired=false) {
  const pending=s.threats.find(e=>e.kind==='nova');
  const traffic=s.threats.filter(e=>e!==pending);
  const finale=s.station===7, follow=s.station>=6 && slot%2===1;
  const opposite=follow ? s.lastNovaX : finale && slot>0 ? s.firstNovaX : null;
  const gaps=(s.station===5 ? lanes : novaLanes).filter(x=>opposite===null ||
    ((x<180)!==(opposite<180) && Math.abs(x-opposite)>=125));
  const first=pending ? Math.max(0,gaps.indexOf(pending.x)) : roll(s,gaps.length);
  const gap=finale && slot===0 ? 104 : follow ? 68 : 76;
  const wellStart=paired?roll(s,lanes.length):0;
  const choices=[];
  for(let i=0;i<gaps.length;i++) {
    const x=gaps[(i+first)%gaps.length];
    const nova={...body('nova',x,0,0,0,0,novaTiming.life,novaTiming.warning+lead),
      gap,warning:novaTiming.warning,follow};
    if(paired) {
      for(let j=0;j<lanes.length;j++) choices.push([nova,blackHole(lanes[(wellStart+j)%lanes.length])]);
    } else choices.push([nova]);
  }
  const chosen=reserveEncounter(s,traffic,choices);
  if(chosen && !lead) {
    if(slot===0) s.firstNovaX=chosen[0].x;
    s.lastNovaX=chosen[0].x;
  }
}

// Keep scheduled hazards on time, even for a pilot hugging a wall.
// Try every layout first. If none fits, drop only conflicting lower
// priority traffic. A well that has already been announced never moves.
function reserveEncounter(s,traffic,choices) {
  const options=[traffic,traffic.filter(e=>e.kind!=='bolt'),
    traffic.filter(e=>environmental.has(e.kind)),traffic.filter(e=>e.kind==='well')];
  for(const remaining of options) {
    if(remaining.filter(e=>environmental.has(e.kind)).length+choices[0].length>2) continue;
    for(const encounter of choices) {
      const route=findRoute(s,[...remaining,...encounter]);
      if(!route) continue;
      const survivors=traffic.filter(e=>remaining.includes(e)||
        (!environmental.has(e.kind)&&routeClear(route,[e],s.tick)));
      route.until=Math.max(route.until,...survivors.map(e=>s.tick+e.delay+e.life-e.age));
      s.route=route;
      s.threats=[...survivors,...encounter];
      return encounter;
    }
  }
  return null;
}

function fallingRock(s,x,large) {
  const speed=(s.station<3 ? 128 : 149)+roll(s,33);
  const radius=large?19:11+roll(s,4);
  const vx=(x<180?1:-1)*(.28+roll(s,39)/100);
  const vy=Math.sqrt((speed/60)**2-vx**2);
  return body('rock',x,-radius,vx,vy,radius,Math.ceil((640+2*radius)/vy),rockTiming.warning,large?4:2);
}

function hazards(s,station) {
  const seconds=s.wave/60;
  const well=station.wells?.includes(seconds);
  const slot=station.novas?.indexOf(seconds)??-1;
  if(well && s.station===7) {
    reserveNova(s,station.novas.indexOf(seconds+2),novaTiming.lead,true);
    return;
  }
  if(slot>=0) { reserveNova(s,slot); return; }

  const storm=station.storms?.includes(seconds) || (s.circuit>=3 && s.station<2 && seconds===6);
  const debris=seconds===station.debris;
  const rock=station.rock && s.wave%station.rock===0;
  if(!(well||rock||storm||debris)) return;
  const active=s.threats.filter(e=>environmental.has(e.kind));
  if(active.length>=2 && !well && !storm && !debris) return;
  // Reserve two slots for the drifting debris field.
  if(rock && station.debris && seconds>station.debris-7 && seconds<station.debris) return;
  const nextPair=s.station===7 && station.wells.some(t=>t>seconds&&t-seconds<7);
  if(nextPair && !well && !storm) return;
  if(storm) {
    const positions=[clamp(s.x,32,328),...lanes];
    reserveEncounter(s,s.threats,positions.map(x=>[body('storm',x,0,0,0,32,126,99)]));
    return;
  }
  const first=roll(s,lanes.length);
  const positions=lanes.map((_,i)=>lanes[(first+i)%lanes.length]);
  if(well) {
    reserveEncounter(s,s.threats,positions.map(x=>[blackHole(x)]));
  } else if(debris) {
    const fields=positions.map(x=>{
      const rocks=[fallingRock(s,x,true),fallingRock(s,x<180?276:84,false)];
      rocks[1].delay+=21;
      return rocks;
    });
    if(reserveEncounter(s,s.threats,fields)) s.debris=294;
  } else {
    for(const x of positions) if(admit(s,[fallingRock(s,x,roll(s,3)===0)])) break;
  }
}

const patterns = [
  ['hunter','hunter','drifter','hunter','scout'],
  ['hunter','drifter','carrier','scout','hunter','diver'],
  ['hunter','diver','drifter','carrier','hunter'],
  ['hunter','interceptor','carrier','diver','drifter','hunter'],
  ['hunter','carrier','interceptor','diver'],
  ['hunter','drifter','diver','scout'],
  ['hunter','interceptor','diver','carrier','hunter'],
  ['hunter','diver','interceptor','carrier','hunter','drifter']
];
const directionTowardCenter=x=>x>180?-1:1;

function scout(s,role,x,delay=0) {
  const speed=circuitInfo(s).speed;
  const tank=role==='interceptor';
  const vy=(tank?1.03:1.42)*speed;
  const hp=tank?4:role==='escort'?2:1;
  const e={...body('scout',x,-14,0,vy,tank?15:10,Math.ceil(674/vy),delay,hp),role};
  const dir=directionTowardCenter(x);
  if(role==='drifter') {
    const vx=dir*speed*1.09;
    const period=Math.round(56/speed);
    e.vx=vx;
    e.turns=[{at:period,vx:-vx,vy},{at:period*3,vx,vy},{at:period*5,vx:-vx,vy}];
    // Keep the weaving path inside the playfield on the outer lanes.
    if(x!==180) {
      e.x+=dir*27;
      e.vx*=.75;
      for(const turn of e.turns) turn.vx*=.75;
    }
  }
  if(role==='diver') {
    const at=Math.round(130/speed);
    e.diveAt=at;
    const vx=clamp((s.x-x)/100,-1.05,1.05);
    e.turns=[{at,vx,vy:3.15*speed}];
    e.life=at+Math.ceil((674-at*vy)/(3.15*speed));
  }
  return e;
}

function flanker(s,side,delay=48) {
  const speed=circuitInfo(s).speed;
  const vx=side*1.9*speed;
  const y=[139,186,242,282][roll(s,4)];
  const e=body('flanker',side===1?-13:373,y,vx,0,12,Math.ceil(386/Math.abs(vx)),delay,2);
  if(s.station>=3 || s.circuit>1) {
    const at=Math.round(125/Math.abs(vx));
    if(roll(s,3)===0) {
      e.turns=[{at,vx:-vx,vy:0}];
      e.life=at*2+1;
    } else {
      e.turns=[{at,vx,vy:y>200?-1.4:1.4},{at:at+34,vx,vy:0}];
    }
  }
  return e;
}

function regularTraffic(s,station) {
  if(s.debris>96) return;
  const count=()=>s.threats.filter(e=>e.kind==='scout'||e.kind==='flanker').length;
  const tier=Math.min(3,s.circuit-1);
  const interval=station.scout-tier*4;
  const elapsed=s.wave-36;
  // Leave the final few seconds to the active formation.
  if(elapsed>=0 && elapsed%interval===0 && count()<6 && station.seconds*60-s.wave>125) {
    const slot=elapsed/interval;
    const sequence=patterns[s.station];
    let role=sequence[slot%sequence.length];
    if(tier && slot%5===2) role=tier>=2?'interceptor':'diver';
    if(tier===3 && slot%4===3) role='carrier';
    const x=columns[(slot+Math.floor(slot/3))%3];
    const enemy=scout(s,role,x);
    if(admit(s,[enemy]) && role==='carrier' && count()<6) {
      const dir=directionTowardCenter(x);
      const cover=scout(s,'escort',x+dir*63);
      cover.y=enemy.y+21;
      cover.vx=-dir*1.5;
      cover.turns=[{at:42,vx:0,vy:cover.vy}];
      admit(s,[cover]);
    }
  }
  const flank=station.flank || (tier>=2?345:0);
  if(flank && s.wave%flank===0 && count()<6) {
    const side=s.wave/flank%2===1?1:-1;
    admit(s,[flanker(s,side)]);
    if((s.station>=6||tier===3) && count()<6) admit(s,[flanker(s,-side,85)]);
  }
}

function bolt(x,y,vx,vy,delay) {
  // Quantize trig output before deriving lifetime on different JS engines.
  vx=Math.round(vx*1e6)/1e6;
  vy=Math.round(vy*1e6)/1e6;
  const life=Math.ceil(Math.min(vy>0?(654-y)/vy:Infinity,
    vx>0?(385-x)/vx:vx<0?(-25-x)/vx:Infinity));
  return body('bolt',x,y,vx,vy,3,life,delay);
}

function volley(s,shots) {
  if(s.threats.filter(e=>e.kind==='bolt').length+shots.length<=12) admit(s,shots);
}

// Predict only the launch position. Aim freezes when the warning appears.
function enemyFire(s,e,station) {
  const flank=e.kind==='flanker', tank=e.role==='interceptor';
  const speed=station.speed*circuitInfo(s).speed/60;
  const first=flank ? 37 : Math.round((tank?105:e.role==='hunter'?87:122)/circuitInfo(s).speed);
  const second=tank && e.age===first+108;
  if((e.age!==first&&!second) || e.role==='diver'||e.role==='carrier') return;
  const aim=flank||tank||e.role==='hunter'||e.role==='escort';
  const burst=flank && (s.station>=6 || s.circuit>1);
  const delay=flank?32:36;
  const launch=project(e,delay);
  const angle=aim ? Math.atan2(s.x-launch.x,s.y-launch.y) : 0;
  const offsets=burst?[-.14,0,.14]:tank?[-.12,.12]:[0];
  const shots=offsets.map((offset,i)=>{
    const stagger=burst?i*7:0;
    const from=stagger?project(e,delay+stagger):launch;
    const a=angle+offset;
    return {...bolt(from.x,from.y,speed*Math.sin(a),speed*Math.cos(a),delay+stagger),shooter:e};
  });
  volley(s,shots);
}

function advanceTraffic(s,station) {
  const shooters=[];
  const well=s.threats.find(e=>e.kind==='well'&&!e.delay);
  for(const e of s.threats) {
    if(e.delay) {e.delay--; continue;}
    advanceBody(e);
    if(e.kind==='bolt' && well) bend(e,well);
    if(e.kind==='scout'||e.kind==='flanker') shooters.push(e);
  }
  for(const e of shooters) enemyFire(s,e,station);
}
function fan(s,x,y,angles,aim=false) {
  const b=s.boss;
  const speed=(164+14*(b.phase-1))*circuitInfo(s).speed/60;
  const base=aim?Math.atan2(s.x-x,s.y-y):0;
  volley(s,angles.map(a=>bolt(x,y,speed*Math.sin(base+a),speed*Math.cos(base+a),42)));
}

// A closed collar slides to the next bay, flashes, then opens. The glowing
// seal is the actual hit target. Arms can charge independently of the hub.
function bossTurn(s) {
  if(s.wave===1200) {
    s.threats=[]; s.route=null;
    s.boss={x:180,y:105,hp:BOSS_HP,phase:1,side:1,clock:0,beat:0};
  }
  const b=s.boss;
  const phase=b.hp>35?1:b.hp>17?2:3;
  if(b.phase!==phase) {
    b.phase=phase; b.clock=0;
    s.events.push({kind:'rupture',x:b.x,y:b.y});
  }
  const duration=[0,178,166,150][phase];
  if(b.clock===0) {
    b.side*=-1;
    b.destination=phase===1 ? [85,265,180][b.beat%3] : 180+b.side*(phase===2?46:70);
    b.beat++;
  }
  const travel=phase===3?4.5:3.6;
  b.x+=clamp(b.destination-b.x,-travel,travel);
  b.tray=phase===1?0:phase===2?b.side*48:(b.beat%3?0:-b.side*48);
  b.targetX=b.x+b.tray;
  b.targetY=b.y;
  b.open=b.clock>=78 && b.clock<145;
  if(b.clock===10) {
    if(phase===1) fan(s,b.x,b.y+12,[-.48,-.24,0,.24,.48]);
    else if(phase===2) fan(s,b.x-48,b.y+10,[-.16,0,.16],true);
    else fan(s,b.x,b.y+12,b.beat%2?[-.6,-.4,-.2,0,.2,.4,.6]:[-.11,0,.11],b.beat%2===0);
  }
  if(phase===2 && b.clock===72) fan(s,b.x+48,b.y+10,[-.14,0,.14],true);
  if(phase===3 && b.clock===85) fan(s,b.x,b.y+12,[-.12,0,.12],true);
  b.clock=(b.clock+1)%duration;
}

function gravity(x,y,well) {
  const dx=well.x-x;
  if(Math.abs(well.y-y)>gravityReach||Math.abs(dx)>142) return 0;
  return Math.sign(dx)*gravityStep*(1-Math.abs(dx)/175);
}

function bend(shot,well) {
  const previous=shot.bend??0;
  shot.bend=clamp(previous+2.4*gravity(shot.x,shot.y,well),-bendLimit,bendLimit);
  shot.x+=shot.bend-previous;
}

function award(s,points) {
  const amount=points*(s.double?2:1);
  s.score+=amount;
  return amount;
}

function pickupTurn(s,station) {
  if(s.wave===station.drop*60 && (s.station===0 || roll(s,4)!==0)) {
    let type=['express','double','seal'][roll(s,3)];
    if(type==='seal' && s.seal) type='express';
    if(s.lives<3 && !s.spareOffered && roll(s,6)===0) {
      type='life'; s.spareOffered=true;
    }
    const dx=68+roll(s,54);
    s.pickup={x:s.x+directionTowardCenter(s.x)*dx,y:-14,type};
  }
  const p=s.pickup;
  if(!p) return;
  p.y+=2.3;
  if(p.y>655) s.pickup=null;
  else if(touching(s,p,19)) {
    if(p.type==='life') s.lives=Math.min(3,s.lives+1);
    if(p.type==='seal') s.seal=true;
    if(p.type==='express') { s.express=360; s.cooldown=Math.min(6,s.cooldown); }
    if(p.type==='double') s.double=480;
    s.events.push({kind:'pickup',...p});
    s.pickup=null;
  }
}

const touching=(a,b,distance)=>(a.x-b.x)**2+(a.y-b.y)**2<=distance**2;

function scoreKill(s,e) {
  s.chain++; s.lastKill=s.tick;
  const value=e.role==='interceptor'?300:({scout:100,flanker:200,rock:50})[e.kind];
  award(s,value*multiplier(s.chain));
  s.events.push({kind:'burst',x:e.x,y:e.y});
  if(e.kind==='scout' && (++s.scouts%4===0 || e.role==='carrier')) s.letters.push({x:e.x,y:e.y});
}

// Replace one large rock with two small, clearly separated shards only
// when there is room for both and a safe way past their new trajectories.
function shatter(s,e) {
  if(e.radius<18 || e.y>355 || s.threats.some(t=>!t.gone&&environmental.has(t.kind))) return;
  const fragments=[-1,1].map(dir=>body('rock',e.x+dir*10,e.y,dir*.85,e.vy+.4,7,Math.ceil((647-e.y)/(e.vy+.4)),0,1));
  admit(s,fragments);
}

function deflectRock(s, rock, shot) {
  s.events.push({ kind: 'rock-hit', x: shot.x, y: shot.y });
  const offset = clamp((rock.x - shot.x) / rock.radius, -1, 1);
  const vx = clamp(rock.vx + offset * 0.34, -0.6, 0.6);
  if (vx === rock.vx) return;
  const candidate = { ...rock, vx };
  if (!preservesRoute(s, [candidate])) return;
  const traffic = s.threats.filter(e => !e.gone).map(e => e === rock ? candidate : e);
  const route = findRoute(s, traffic);
  if (!route) return;
  rock.vx = vx;
  s.route = route;
}


function collide(s) {
  const wells=s.threats.filter(e=>e.kind==='well'&&!e.delay);
  for(const shot of s.shots) {
    shot.y-=8;
    for(const well of wells) bend(shot,well);
    if(wells.some(e=>touching(shot,e,e.radius))) { shot.used=true; continue; }
    const target=s.threats.find(e=>e.hp>0&&!e.delay&&touching(shot,e,e.radius+3));
    if(target) {
      shot.used=true;
      if(--target.hp===0) {
        target.gone=true; scoreKill(s,target);
        if(target.kind==='rock') shatter(s,target);
      } else if(target.kind==='rock') deflectRock(s,target,shot);
      else if(target.role==='interceptor') s.events.push({kind:'rock-hit',x:shot.x,y:shot.y});
    } else if(s.boss?.hp>0 && touching(shot,{x:s.boss.targetX,y:s.boss.targetY},21)) {
      shot.used=true;
      if(s.boss.open && --s.boss.hp===0) {
        award(s,2000);
        s.events.push({kind:'burst',x:s.boss.x,y:s.boss.y});
      }
    }
  }
  s.shots=s.shots.filter(p=>!p.used&&p.y>-8);
  s.letters=s.letters.filter(letter=>{
    letter.y+=100/60;
    if(!touching(s,letter,16)) return letter.y<651;
    const points=award(s,250);
    s.events.push({kind:'letter',x:letter.x,y:letter.y,points});
    return false;
  });
  s.threats=s.threats.filter(e=>{
    if(e.gone) return false;
    if(e.kind!=='bolt') return true;
    if(!e.age&&e.shooter?.gone) return false;
    return e.delay||!wells.some(w=>touching(w,e,w.radius));
  });
  const hit=s.threats.some(e=>{
    if(e.delay) return false;
    if(e.kind==='nova') return Math.abs(s.x-e.x)+FIELD.radius>e.gap/2;
    if(e.kind==='storm') return Math.abs(s.x-e.x)<=e.radius+FIELD.radius;
    return touching(s,e,e.radius+FIELD.radius);
  });
  if(hit&&!s.shield) {
    if(s.seal) {
      s.seal=false; s.shield=75;
      s.events.push({kind:'saved',x:s.x,y:s.y});
    } else {
      s.lives--; s.chain=0;
      s.events.push({kind:'hit',x:s.x,y:s.y});
      if(!s.lives) s.end='Skiff lost';
      else {
        s.x=180; s.y=576; s.shield=120;
        s.threats=s.threats.filter(e=>e.kind!=='bolt');
        s.route=null;
      }
    }
  }
  s.threats=s.threats.filter(e=>e.age<e.life);
}

function nextStation(s) {
  if(s.boss?.hp>0) { s.end='Gate closed'; return; }
  award(s,500);
  const delivered=s.station===STATIONS.length-1;
  if(delivered) {
    s.circuit++; s.spareOffered=false;
    s.events.push({kind:'dispatch',x:180,y:320});
  }
  Object.assign(s,{ station:delivered?0:s.station+1, wave:0, interlude:delivered?CIRCUIT_PAUSE:120,
    scouts:0, chain:0, lastKill:-121, x:180, y:576, shield:0, cooldown:0, threats:[], shots:[],
    letters:[], debris:0, pickup:null, boss:null, route:null, firstNovaX:null, lastNovaX:null });
}

export function step(s,input=neutral) {
  s.events=[];
  if(s.end) return;
  s.tick++;
  if(s.interlude) { s.interlude--; return; }
  const station=STATIONS[s.station];
  s.wave++;
  if(s.debris) s.debris--;
  if(s.shield) s.shield--;
  if(s.cooldown) s.cooldown--;
  if(s.express) s.express--;
  if(s.double) s.double--;
  if(s.tick-s.lastKill>120) s.chain=0;
  const well=s.threats.find(e=>e.kind==='well'&&!e.delay);
  const drift=well?gravity(s.x,s.y,well):0;
  s.x=clamp(s.x+input.x/127*4+drift,8,352);
  s.y=clamp(s.y+input.y/127*4,520,632);
  pickupTurn(s,station);
  if(input.fire&&!s.cooldown) {
    s.shots.push({x:s.x,y:s.y-8});
    s.cooldown=s.express?6:10;
    s.events.push({kind:'fire'});
  }
  if(s.station===4 && s.wave>=1200) bossTurn(s);
  else if(s.wave<station.seconds*60) { hazards(s,station); regularTraffic(s,station); }
  advanceTraffic(s,station);
  collide(s);
  if(!s.end && (s.boss?.hp===0 || s.wave===station.seconds*60)) nextStation(s);
}
