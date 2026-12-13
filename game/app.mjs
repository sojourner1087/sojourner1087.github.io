import { RULESET_VERSION, STATIONS, circuitInfo, newRun, movement, multiplier, clamp, step } from './simulation.mjs';
import { createRenderer } from './render.mjs';
import { playEvent, soundOn, soundscape, toggleSound, tone } from './audio.mjs';
import { leaderboardRequest, rankedFlight } from './leaderboard.mjs';

const id = name => document.getElementById(name);
const field = id('field'), stage = id('stage');
const images = ['horizon','relays-a','relays-b'].map(name => {
  const img = new Image();
  img.src = 'art/' + name + '.webp';
  return img;
});
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const draw = createRenderer({background:id('space'), models:id('models'), field, images, reduced});
const pointer = {x:0, y:0};
const offline = location.protocol === 'file:';
const panel = id('panel'), keys = new Set();
const held = new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS','Space']);
const pad = (value, length) => String(value).padStart(length, '0');
const touchDevice = () => matchMedia('(pointer: coarse)').matches;
const storageKey = 'dead-letter-orbit.records.v' + RULESET_VERSION;
let record = { best: 0, furthest: 0, flights: 0 };
try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  for (const key of Object.keys(record)) if (Number.isSafeInteger(stored?.[key]) && stored[key] >= 0) record[key] = stored[key];
} catch { /* Storage is optional in private browsing. */ }

let run, mode = 'hangar', dialogKind = '', touchMode = false, drag = null, tapShot = false;
let frame = 0, previous = null, accumulator = 0, effects = [], passed = new WeakSet();
let ranked, launchRequest, submitting = false, boardRevision = 0;
const desktopHelp = 'Move with WASD or arrow keys. Hold Space to fire. Press Esc to pause.';
const touchHelp = 'Drag anywhere on the field to steer. The skiff fires automatically, even when you lift your thumb.';

for (const [i, station] of STATIONS.entries()) {
  const node = document.createElement('li');
  const marker = document.createElement('span'); marker.className = 'node';
  const atlas = i > 0 && i < 5 ? 'a' : 'b';
  const quadrant = i === 0 ? 0 : (i-1)%4;
  marker.style.backgroundImage = 'url(art/relays-' + atlas + '.webp)';
  marker.style.backgroundPosition = (quadrant%2 ? '99%' : '1%') + ' ' + (quadrant>1 ? '99%' : '1%');
  node.append(marker, station.name); id('route').append(node);
  const label = document.createElement('li'); label.textContent = station.name; id('flight-route').append(label);
}

function showRecord() {
  id('best').textContent = pad(record.best, 6);
  id('flights').textContent = pad(record.flights, 3);
  id('furthest').firstChild.textContent = (record.furthest ? pad(record.furthest, 2) : '—') + ' ';
  [...id('route').children].forEach((node, i) => node.classList.toggle('reached', i < record.furthest));
}
showRecord();

function showLeaderboard(rows) {
  boardRevision++;
  id('leaderboard-rows').replaceChildren(...rows.map(({ initials, score }, i) => {
    const row = document.createElement('tr');
    for (const value of [i + 1, initials, pad(score, 6)]) row.insertCell().textContent = value;
    return row;
  }));
  id('leaderboard-table').hidden = !rows.length;
  id('leaderboard-status').hidden = Boolean(rows.length);
  id('leaderboard-status').textContent = 'No ranked runs yet.';
}

async function refreshLeaderboard() {
  if (offline) {
    id('leaderboard-status').textContent = 'Ranked flights are available on the hosted game.';
    return;
  }
  const revision = ++boardRevision;
  try {
    const { rows, version } = await leaderboardRequest();
    if (version !== RULESET_VERSION) throw new Error('Leaderboard version mismatch.');
    if (revision === boardRevision) showLeaderboard(rows);
  } catch {
    if (revision === boardRevision && id('leaderboard-table').hidden) {
      id('leaderboard-status').textContent = 'Leaderboard temporarily unavailable.';
    }
  }
}
refreshLeaderboard();

async function switchAudio() {
  await toggleSound(id('sound'), id('sound-label'));
  if (mode === 'flying') field.focus({ preventScroll: true });
}
id('sound').addEventListener('click', switchAudio);

window.addEventListener('pointermove', e => {
  if (mode !== 'hangar' || e.pointerType !== 'mouse') return;
  pointer.x = e.clientX / window.innerWidth * 2 - 1;
  pointer.y = e.clientY / window.innerHeight * 2 - 1;
});
let lastDock = -Infinity;
function dock(time) {
  if (mode !== 'hangar') return;
  if (time - lastDock >= (reduced.matches ? 250 : 30)) {
    draw(time, null, [], pointer);
    lastDock = time;
  }
  frame = requestAnimationFrame(dock);
}
frame = requestAnimationFrame(dock);
new ResizeObserver(() => {
  if (run && mode !== 'flying') draw(performance.now(),run,effects);
}).observe(field);

function releaseDrag() {
  if (drag && field.hasPointerCapture(drag.id)) field.releasePointerCapture(drag.id);
  drag = null;
}

function clearInput() {
  keys.clear(); tapShot = false;
  releaseDrag();
}

function setTouchMode(enabled) {
  touchMode = enabled;
  document.querySelector('.aside-help').textContent = enabled ? touchHelp : desktopHelp;
}

const hud = {};
function updateHud() {
  if (hud.run !== run) {
    for (const key of Object.keys(hud)) delete hud[key];
    hud.run = run;
  }
  const station = STATIONS[run.station];
  const combo = multiplier(run.chain) * (run.double ? 2 : 1);
  const time = Math.ceil(station.seconds - run.wave/60);
  if (hud.score !== run.score) id('score').textContent = pad(run.score, 6);
  if (hud.combo !== combo) id('combo').textContent = '×' + combo;
  if (hud.lives !== run.lives) {
    id('lives').setAttribute('aria-label', run.lives + ' lives');
    [...id('lives').children].forEach((icon,i) => { icon.style.opacity = i<run.lives ? '1' : '.2'; });
  }
  id('combo-bar').style.transform = 'scaleX(' + (run.chain ? Math.max(0, 1-(run.tick-run.lastKill)/120) : 0) + ')';
  id('progress').style.transform = 'scaleX(' + run.wave/(station.seconds*60) + ')';
  if (hud.time !== time) id('timer').textContent = Math.floor(time/60) + ':' + pad(time%60,2);
  if (hud.interlude !== Boolean(run.interlude)) id('transition').hidden = !run.interlude;
  if (hud.station !== run.station) {
    const nextCircuit = run.circuit > 1 && run.station === 0;
    id('station-label').textContent = 'C' + run.circuit + ' · ' + pad(run.station + 1, 2) + ' / ' + station.name;
    id('practice').hidden = Boolean(ranked);
    id('dispatch-label').textContent = nextCircuit ? 'Delivery confirmed' : 'Approaching station';
    id('incoming').textContent = nextCircuit ? circuitInfo(run).name : station.name;
    id('dispatch-detail').textContent = nextCircuit ? 'New dispatch · Circuit ' + run.circuit : '';
    [...id('flight-route').children].forEach((item, i) => {
      if (i === run.station) item.setAttribute('aria-current','step');
      else item.removeAttribute('aria-current');
    });
  }
  Object.assign(hud, {score:run.score, combo, time, lives:run.lives, station:run.station, interlude:Boolean(run.interlude)});
}

function input() {
  const down = (...codes) => codes.some(code => keys.has(code));
  let x = Number(down('ArrowRight','KeyD')) - Number(down('ArrowLeft','KeyA'));
  let y = Number(down('ArrowDown','KeyS')) - Number(down('ArrowUp','KeyW'));
  if (drag) { x = (drag.x - run.x) / 4; y = (drag.y - run.y) / 4; }
  const value = movement(x, y, touchMode || down('Space') || tapShot);
  tapShot = false;
  return value;
}

function animate(time) {
  if (mode !== 'flying') return;
  if (previous !== null) accumulator += Math.min(time - previous, 200);
  previous = time;
  while (accumulator + 1e-8 >= 1000/60 && !run.end) {
    const stationBefore = run.station, circuitBefore = run.circuit;
    const bossHealth = run.boss?.hp;
    const controls = input();
    ranked?.record(run.tick, controls);
    step(run, controls); accumulator -= 1000/60;
    if (circuitBefore !== run.circuit) ranked?.advance(run);
    if (run.station !== stationBefore) { effects = []; releaseDrag(); tone(460,.25,'triangle',800); }
    soundscape(run);
    for (const event of run.events) {
      const kind = event.kind === 'burst' && bossHealth && run.station !== stationBefore ? 'engine' : event.kind;
      const feedback = {x:run.x, y:run.y, ...event, kind, tick:run.tick};
      effects.push(feedback);
      playEvent(feedback);
    }
    if (bossHealth && run.boss && run.boss.hp < bossHealth) {
      effects.push({x:run.boss.targetX, y:run.boss.targetY+14, kind:'rock-hit', tick:run.tick});
    }
    for (const e of run.threats) {
      if (e.kind !== 'bolt' || e.delay || run.shield || passed.has(e)) continue;
      const dx = e.x-run.x, dy = e.y-run.y;
      if (dx*dx+dy*dy < 19*19 && dx*e.vx+dy*e.vy > 0) {
        passed.add(e);
        const skim = {kind:'skim',x:e.x,y:e.y,tick:run.tick};
        effects.push(skim);
        playEvent(skim);
      }
    }
  }
  effects = effects.filter(p => run.tick - p.tick < 56);
  draw(time,run,effects); updateHud();
  if (run.end) { finish(); return; }
  frame = requestAnimationFrame(animate);
}

function fly() {
  closePanel();
  mode = 'flying'; previous = null; accumulator = 0;
  field.focus({ preventScroll: true });
  frame = requestAnimationFrame(animate);
}

async function launch() {
  if (offline) { beginFlight(null); return; }
  const request = Symbol();
  launchRequest = request;
  mode = 'launching';
  clearInput();
  cancelAnimationFrame(frame);
  showPanel('launch', 'Preparing ranked flight', '<p>Getting a run ID from Orbital Post.</p>',
    [['Play practice', () => beginFlight(null)], ['Hangar', hangar]]);
  try {
    const ticket = await leaderboardRequest('start', { version: RULESET_VERSION });
    if (launchRequest !== request) return;
    beginFlight(ticket);
  } catch (error) {
    if (launchRequest !== request) return;
    launchRequest = null;
    if (['localhost','127.0.0.1','[::1]'].includes(location.hostname) &&
        (error instanceof SyntaxError || error.status === 404 || error.status === 501)) {
      beginFlight(null);
      return;
    }
    const explanation = error.status === 409 ? 'Reload the game to start a ranked flight.' : 'You can keep playing in practice mode.';
    showPanel('launch', 'Ranked flight unavailable', '<p>' + explanation + '</p>',
      [['Play practice', () => beginFlight(null)], ['Try again', launch], ['Hangar', hangar]]);
  }
}

function beginFlight(ticket) {
  cancelAnimationFrame(frame); clearInput(); closePanel();
  launchRequest = null;
  ranked = ticket ? rankedFlight(ticket) : null;
  run = newRun(ticket?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]);
  id('flight-mode').textContent = ranked ? 'Ranked flight' : 'Practice flight';
  effects = [];
  passed = new WeakSet();
  id('field-box').append(stage);
  id('hangar').hidden = true; id('cockpit').hidden = false;
  document.body.classList.add('in-flight');
  updateHud(); fly();
}

function hangar() {
  closePanel(); cancelAnimationFrame(frame); clearInput();
  launchRequest = null;
  mode = 'hangar'; run = null; ranked = null;
  document.body.classList.remove('in-flight');
  id('hangar').prepend(stage);
  id('cockpit').hidden = true; id('hangar').hidden = false;
  lastDock = -Infinity;
  frame = requestAnimationFrame(dock);
  showRecord(); id('launch').focus({ preventScroll: true });
  refreshLeaderboard();
}

function stopFlight() {
  mode = 'paused'; cancelAnimationFrame(frame); clearInput();
}

function closePanel() {
  if (panel.open) panel.close();
  dialogKind = '';
}

function showPanel(kind, title, content, actions) {
  dialogKind = kind;
  id('board').hidden = kind !== 'scores';
  id('route').hidden = kind !== 'route';
  panel.scrollTop = 0;
  id('panel-title').textContent = title;
  id('panel-body').innerHTML = content;
  id('panel-actions').replaceChildren();
  for (const [i, [text, act]] of actions.entries()) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = i ? 'secondary' : 'primary'; btn.textContent = text;
    btn.addEventListener('click', act); id('panel-actions').append(btn);
  }
  if (!panel.open) panel.showModal();
  id('panel-actions').firstChild.focus({ preventScroll: true });
}

function pause() {
  if (mode !== 'flying') return;
  stopFlight();
  pausePanel();
}

function pausePanel() {
  showPanel('pause','Flight paused','<p>' + circuitInfo(run).name + ' · Circuit ' + run.circuit + '<br>' + STATIONS[run.station].name + ' · Station ' + (run.station+1) +
    ' of 8</p><p>' + (touchMode ? touchHelp : desktopHelp) + '</p>',
    [['Resume', fly], ['Restart', ranked ? launch : () => beginFlight(null)],
     [soundOn ? 'Mute' : 'Sound on', async () => { await switchAudio(); if (dialogKind === 'pause') pausePanel(); }],
     ['Hangar', hangar]]);
}

function resultsContent(score) {
  return '<p>Final score <strong class="result-number">' + pad(score, 6) +
    '</strong></p><p>Circuit ' + run.circuit + ' · ' + circuitInfo(run).name + '<br>Station ' + (run.station + 1) + ' · ' + STATIONS[run.station].name +
    '<br>Personal best on this device · ' + pad(record.best, 6) + '</p><p id="result-status" role="status"></p>';
}

function showResults(status, retry, score = run.score) {
  const actions = [['Fly again', launch], ['Hangar', hangar]];
  if (retry) actions.unshift(['Retry verification', retry]);
  showPanel('results', run.end, resultsContent(score), actions);
  id('result-status').textContent = status;
}

async function verifyResult(flight) {
  showResults('Verifying ranked score…');
  try {
    const result = await flight.finish(run);
    if (ranked !== flight || mode !== 'results' || dialogKind !== 'results') return;
    if (result.status === 'qualified') showInitials(flight, result.score);
    else showResults('Verified score. Outside the global top 10.', null, result.score);
  } catch (error) {
    if (ranked !== flight || mode !== 'results' || dialogKind !== 'results') return;
    const retry = !error.status || error.status >= 500;
    showResults(retry ? 'Ranked verification is temporarily unavailable.' : error.message,
      retry ? () => verifyResult(flight) : null);
  }
}

function showInitials(flight, score) {
  const skip = () => showResults('Score saved on this device.', null, score);
  showPanel('initials', 'You made the top 10', resultsContent(score) +
    '<label for="initials">Enter one to three initials</label>' +
    '<input id="initials" name="initials" maxlength="3" pattern="[A-Za-z]{1,3}" required ' +
    'autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done">',
    [['Post score', post], ['Skip', skip]]);
  id('initials').focus();

  async function post() {
    const field = id('initials');
    if (submitting || !field.reportValidity()) return;
    submitting = true;
    const buttons = [...id('panel-actions').children];
    for (const button of buttons) button.disabled = true;
    const status = id('result-status');
    status.textContent = 'Posting score…';
    try {
      const result = await leaderboardRequest('submit', {
        runId: flight.runId, token: flight.token, initials: field.value
      });
      showLeaderboard(result.rows);
      showResults(result.status === 'accepted' ? 'Score posted at rank ' + result.rank + '.' :
        'The top 10 cutoff moved before your score was posted.', null, score);
    } catch (error) {
      status.textContent = error.status ? error.message : 'Could not post your score. Try again.';
      for (const button of buttons) button.disabled = false;
    } finally {
      submitting = false;
    }
  }
}

function finish() {
  mode = 'results'; clearInput();
  record.best = Math.max(record.best, run.score);
  record.furthest = Math.max(record.furthest, run.circuit>1 ? STATIONS.length : run.station+1); record.flights++;
  try { localStorage.setItem(storageKey,JSON.stringify(record)); } catch { /* Results still work without persistent storage. */ }
  showRecord();
  if (ranked) verifyResult(ranked);
  else showResults('Practice score saved on this device.');
}

id('launch').addEventListener('click', e => { setTouchMode(e.pointerType === 'touch' || touchDevice()); launch(); });
id('pause').addEventListener('click',pause);
id('scores-open').addEventListener('click', () => {
  showPanel('scores','Global top 10','<p>Endless circuits · Season 2</p>',[['Back to hangar', closePanel]]);
  refreshLeaderboard();
});
id('route-open').addEventListener('click', () => {
  showPanel('route','Flight route','<p>Complete eight deliveries to enter Dark Matter. Event Horizon follows, then Singularity repeats at maximum difficulty.</p>',[['Back to hangar', closePanel]]);
});
id('manual-open').addEventListener('click', () => {
  const duringFlight = mode === 'flying';
  if (duringFlight) stopFlight();
  showPanel('manual','Flight manual','<p><strong>Flight controls</strong><br>' + desktopHelp + ' ' + touchHelp +
    '</p><p><strong>Make the delivery</strong><br>Your skiff flies in the bottom fifth of the field. Shoot drones, catch falling letters for 250 points, and chain kills within two seconds to build your multiplier.</p>' +
    '<p><strong>Read the ambush</strong><br>Dodge the dotted line when a hunter charges. Shoot the gold mail carrier before its escort blocks you. Violet ships dive and armored interceptors need four hits.</p>' +
    '<p><strong>Keep an escape lane</strong><br>Black holes pull the skiff and bend fire. Clip rocks from the side to deflect them. Leave striped storm lanes and get inside the cyan brackets for each nova. Watch for a second pulse.</p>' +
    '<p><strong>Collect special deliveries</strong><br>Wax seals block one hit. Express delivery speeds up fire for six seconds. Registered mail doubles points for eight seconds. Spare parts restore a lost life.</p>' +
    '<p><strong>Break the seal</strong><br>At station 5 follow the target between the arms. Time your shots to arrive when the ring turns gold.</p>' +
    '<p><strong>Endless circuits</strong><br>Finish station 8 to get the next dispatch. Your score, lives and active power-ups carry over. Difficulty tops out on circuit 4.</p>' +
    '<p>Practice scores are saved on this device. Ranked flights compete for the global top 10.</p>',
    duringFlight ? [['Resume flight', fly]] : [['Back to hangar', closePanel],
      ['Practice', () => { setTouchMode(touchDevice()); beginFlight(null); }]]);
});
panel.addEventListener('cancel', e => {
  e.preventDefault();
  if (submitting) return;
  if (dialogKind === 'initials') id('panel-actions').lastChild.click();
  else if (dialogKind === 'results' || dialogKind === 'launch') hangar();
  else if (mode === 'paused') fly();
  else closePanel();
});
id('panel-inner').addEventListener('submit', e => {
  e.preventDefault();
  if (dialogKind === 'initials') id('panel-actions').firstChild.click();
});

window.addEventListener('keydown', e => {
  if (mode !== 'flying' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Escape') { e.preventDefault(); pause(); return; }
  if (!held.has(e.code)) return;
  if (e.code === 'Space' && document.activeElement?.tagName === 'BUTTON') return;
  e.preventDefault();
  if (e.code === 'Space' && !e.repeat) tapShot = true;
  keys.add(e.code);
});
window.addEventListener('keyup', e => { keys.delete(e.code); });
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
matchMedia('(orientation: portrait)').addEventListener('change',pause);

field.addEventListener('pointerdown', e => {
  if (mode !== 'flying' || drag || e.pointerType === 'mouse') return;
  e.preventDefault(); setTouchMode(true);
  field.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, shipX: run.x, shipY: run.y, x: run.x, y: run.y };
});
field.addEventListener('pointermove', e => {
  if (e.pointerId !== drag?.id) return;
  const rect = field.getBoundingClientRect();
  drag.x = clamp(drag.shipX + (e.clientX - drag.startX) * 360 / rect.width, 8, 352);
  drag.y = clamp(drag.shipY + (e.clientY - drag.startY) * 640 / rect.height, 520, 632);
});
for (const event of ['pointerup','pointercancel','lostpointercapture']) field.addEventListener(event, e => {
  if (e.pointerId === drag?.id) drag = null;
});
