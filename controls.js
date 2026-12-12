'use strict';

const element = id => document.getElementById(id);
const canvas = element('flow');
const ctx = canvas.getContext('2d', { alpha: false });
const markers = element('markers');
const markerCtx = markers.getContext('2d');
const panelBody = element('panel-body');
const preset = element('preset');
const palette = element('palette');
const speed = element('speed');
const orbit = element('orbit');
const ambient = element('ambient');
const showMarkers = element('show-markers');
const pauseButton = element('pause');
const view = element('view');
const fullscreen = element('fullscreen');
const announcement = element('announcement');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const renderer = new VortexRenderer();
const camera = new Camera(window.innerWidth, window.innerHeight);
const display = new Camera(window.innerWidth, window.innerHeight);
const MAX_VORTICES = 24;
const HIT_RADIUS = 22;
const pointers = new Map();
const ripples = [];
const cursor = { x: camera.cx, y: camera.cy, visible: false, selected: null };
let vortices = [];
let selectedDirection = 1;
let hoveredVortex = null;
let running = !motionPreference.matches;
let frameId = null, previousTime = null, elapsed = 0;
let immersive = false, idle = false, idleTimer, feedbackTimer;
let quality = 1, frameCost = 0, measuredFrames = 0;
let resizePending = false;

function report(message, warning = false) {
  clearTimeout(feedbackTimer);
  announcement.textContent = message;
  announcement.dataset.warning = String(warning);
  if (message) feedbackTimer = setTimeout(() => { announcement.textContent = ''; }, 3000);
}
function labelButton(button, label) {
  button.title = label;
  button.setAttribute('aria-label', label);
}
function setFieldName(name) {
  preset.value = name;
  element('field-name').textContent = name;
  element('count').textContent = vortices.length + ' / ' + MAX_VORTICES;
}
function applyPalette() {
  const colors = palettes[palette.value];
  element('palette-name').textContent = palette.value;
  element('swatch').style.background = `linear-gradient(135deg, ${colors[3]}, ${colors[2]} 35%, ${colors[1]} 48%, ${colors[4]} 72%, ${colors[5]})`;
  render();
}

// Positions are in world space. The third coordinate staggers the cores in
// depth, which becomes apparent when orbiting or watching them overlap.
function core(x, y, z, size, direction = -1, tilt = 0, turn = 0, phase = -.62) {
  return { x, y, z, size, direction, tilt, turn, phase, clock: 0 };
}
function arrangement(name) {
  switch (name) {
    case 'Singularity':
      return [core(0, 0, 0, 1)];
    case 'Binary':
      return [core(-.48, .07, -.1, .57), core(.49, -.04, .1, .51, 1, -.5, .6)];
    case 'Trinity':
      return [core(-.56, -.3, .18, .41), core(.03, .48, -.23, .47, 1, -.38),
        core(.55, -.23, .18, .4, -1, .47, -.7)];
    case 'Galaxy':
      return [core(0, 0, 0, .78), core(-.76, 0, -.08, .17, -1, .32),
        core(0, .68, -.27, .21, 1, -.55), core(.77, 0, .02, .16, -1, .67),
        core(0, -.72, .26, .23, 1, -.2, .7)];
    case 'Infinity':
      return [core(-.37, 0, 0, .45, 1, -.9, -.8), core(.37, 0, 0, .45, -1, -.9, .8)];
    case 'Chain':
      return Array.from({ length: 5 }, (_, i) => core((i-2) * .36, Math.sin(i*2) * .25,
        Math.cos(i*2) * .19, .252, i%2 ? -1 : 1, i * .35, i * .6));
    case 'Chaos':
      return Array.from({ length: 8 }, (_, i) => {
        const angle = i * TAU / 8 + Math.random() * .3;
        const radius = .41 + Math.random() * .38;
        return core(radius * Math.cos(angle), radius * Math.sin(angle), (i%2 ? -.2 : .2),
          .15 + Math.random() * .17, i%2 ? -1 : 1, angle, Math.random() * TAU);
      });
    default:
      return [-1, 1].map(sign => core((.27 + Math.random() * .27) * sign, Math.random() * .46 - .23,
        Math.random() * .4 - .2, .38 + Math.random() * .25, sign, Math.random() * 1.8 - .9, Math.random() * TAU));
  }
}
function loadPreset(name) {
  pointers.clear();
  ripples.length = 0;
  hoveredVortex = null;
  camera.reset();
  vortices = arrangement(name);
  Object.assign(cursor, { x: camera.cx, y: camera.cy, visible: false, selected: null });
  setFieldName(name);
  report('');
  render();
}

function sizeCanvas() {
  const { width, height } = camera;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const budget = width < 680 ? 820000 : 1150000;
  const scale = Math.min(ratio, Math.sqrt(budget * quality / (width * height)));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  markers.width = Math.round(width * ratio);
  markers.height = Math.round(height * ratio);
  markerCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
  display.resize(canvas.width, canvas.height);
  resizePending = false;
}
function resize() {
  const width = Math.max(1, window.innerWidth), height = Math.max(1, window.innerHeight);
  cursor.x *= width / camera.width;
  cursor.y *= height / camera.height;
  camera.resize(width, height);
  camera.update();
  pointers.clear();
  hoveredVortex = null;
  sizeCanvas();
  render();
}
function matchView(target) {
  target.pitch = camera.pitch;
  target.yaw = camera.yaw;
  target.zoom = camera.zoom;
  target.update();
}
function render() {
  if (resizePending) sizeCanvas();
  matchView(display);
  renderer.render(ctx, display, vortices, palette.value, elapsed, quality);
  drawMarkers();
}
function ring(x, y, radius, color, start = 0, length = TAU) {
  markerCtx.beginPath();
  markerCtx.arc(x, y, radius, start, start + length);
  markerCtx.strokeStyle = color;
  markerCtx.lineWidth = 1.5;
  markerCtx.stroke();
}
function hitSize(projected, vortex) {
  return Math.max(HIT_RADIUS, projected.scale * CORE_RADIUS * vortex.size);
}
function vortexAt(x, y) {
  let closest = null, distance = Infinity;
  for (const vortex of vortices) {
    const center = camera.project(vortex);
    const delta = Math.hypot(center.x - x, center.y - y);
    if (delta <= hitSize(center, vortex) && delta < distance) {
      distance = delta;
      closest = vortex;
    }
  }
  return closest;
}
function drawMarkers() {
  markerCtx.clearRect(0, 0, camera.width, camera.height);
  if (idle) return;
  if (cursor.selected) {
    const point = camera.project(cursor.selected);
    cursor.x = point.x;
    cursor.y = point.y;
  }
  const target = cursor.visible ? cursor.selected || vortexAt(cursor.x, cursor.y) : hoveredVortex;
  canvas.dataset.overCenter = String(Boolean(hoveredVortex));
  for (const vortex of vortices) {
    if (!showMarkers.checked && vortex !== target) continue;
    const center = camera.project(vortex);
    const radius = Math.max(16, center.scale * CORE_RADIUS * vortex.size + 7);
    const angle = vortex.direction * elapsed;
    const color = vortex === target ? '#ffffff' : '#b5e4ff';
    ring(center.x, center.y, radius, color, angle, 1.32);
    ring(center.x, center.y, radius, color, angle + Math.PI, 1.32);
    markerCtx.textAlign = 'center';
    markerCtx.textBaseline = 'middle';
    markerCtx.fillStyle = color;
    markerCtx.font = '18px system-ui, sans-serif';
    markerCtx.fillText(vortex.direction > 0 ? '↻' : '↺', center.x, center.y);
  }
  if (cursor.visible && !target) ring(cursor.x, cursor.y, 7, '#fff');
  for (const effect of ripples) {
    const t = (elapsed - effect.start) / .54;
    const point = camera.project(effect.vortex);
    const size = point.scale * CORE_RADIUS * effect.vortex.size;
    markerCtx.globalAlpha = (1 - t) ** 2;
    ring(point.x, point.y, effect.removing ? (size + 15) * (1 - t) : size + t * 68, '#fff');
  }
  markerCtx.globalAlpha = 1;
}
function ripple(vortex, removing) {
  if (running && !motionPreference.matches) ripples.push({ vortex, removing, start: elapsed });
}
function editComplete(message) {
  hoveredVortex = null;
  setFieldName('Custom');
  report(message);
  render();
}
function removeVortex(vortex) {
  if (!vortex) { report('Press N to select a core first.'); return; }
  ripple(vortex, true);
  vortices.splice(vortices.indexOf(vortex), 1);
  cursor.selected = null;
  editComplete(vortices.length ? 'Vortex removed' : 'Empty field · Click or tap to add a vortex');
}
function addVortex(x, y, direction) {
  if (vortices.length >= MAX_VORTICES) { report('Limit reached: 24 / 24. Remove a core first.', true); return; }
  if (vortexAt(x, y)) { report('A core is already here.'); return; }
  const point = camera.unproject(x, y);
  if (Math.hypot(point.x, point.y, point.z) > 2.4) {
    report('Zoom in or place the core closer to the center.', true);
    return;
  }
  const size = vortices.length ? .38 : .8;
  const vortex = core(point.x, point.y, point.z, size, direction, Math.random() - .5, Math.random() * TAU);
  vortices.push(vortex);
  ripple(vortex, false);
  if (cursor.visible) cursor.selected = vortex;
  editComplete(`${direction > 0 ? 'Clockwise' : 'Counterclockwise'} · ${vortices.length} / ${MAX_VORTICES}`);
}
function setDirection(direction) {
  selectedDirection = direction;
  element('clockwise').setAttribute('aria-pressed', String(direction > 0));
  element('counterclockwise').setAttribute('aria-pressed', String(direction < 0));
  report(direction > 0 ? 'Clockwise selected' : 'Counterclockwise selected');
}

// Size the work to the device after measuring real frames. A slow start or
// returning to a backgrounded tab should not reduce detail.
function monitorCost(duration) {
  frameCost += duration;
  measuredFrames++;
  if (measuredFrames < 45) return;
  if (frameCost / measuredFrames > 32 && quality > .42) {
    quality = Math.max(.42, quality * .75);
    resizePending = true;
  }
  frameCost = measuredFrames = 0;
}
function animate(now) {
  frameId = null;
  if (!running || document.hidden) return;
  const dt = previousTime === null ? 0 : clamp((now - previousTime) / 1000, 0, .065);
  previousTime = now;
  elapsed += dt;
  while (ripples.length && elapsed - ripples[0].start >= .54) ripples.shift();
  vortices.forEach((vortex, i) => {
    const variation = ambient.checked ? 1 + .64 * Math.sin(elapsed * .28 + i * 2.4) : 1;
    vortex.clock += dt * Number(speed.value) * variation;
  });
  if (orbit.checked && !pointers.size) {
    camera.yaw += dt * .12;
    camera.update();
  }
  const start = performance.now();
  render();
  monitorCost(performance.now() - start);
  frameId = requestAnimationFrame(animate);
}
function syncAnimation() {
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  previousTime = null;
  labelButton(pauseButton, running ? 'Pause' : 'Resume');
  pauseButton.setAttribute('aria-pressed', String(!running));
  if (running && !document.hidden) frameId = requestAnimationFrame(animate);
}
function togglePlayback() {
  running = !running;
  if (!running) render();
  syncAnimation();
}
function moveCamera(dx, dy, zoom = 1) {
  orbit.checked = false;
  hoveredVortex = null;
  camera.yaw += dx;
  camera.pitch = clamp(camera.pitch + dy, -Math.PI, Math.PI);
  camera.zoom = clamp(camera.zoom * zoom, .42, 3.8);
  camera.update();
  // The next animation frame will paint the latest pointer position.
  if (!running) render();
}
function resetCamera() {
  orbit.checked = false;
  camera.reset();
  render();
}


// A tap edits only on release. Capturing the pointer keeps drags and
// two-finger gestures separate from edits, even outside the canvas.
canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('pointerdown', event => {
  if (idle) { wake(); return; }
  if (event.button !== 0 && event.button !== 2) return;
  canvas.setPointerCapture(event.pointerId);
  canvas.focus({ preventScroll: true });
  const x = event.clientX, y = event.clientY;
  const vortex = vortexAt(x, y);
  const point = vortex && camera.project(vortex);
  cursor.visible = false;
  cursor.selected = null;
  pointers.set(event.pointerId, {
    startX: x, startY: y, x, y, vortex, point, button: event.button, dragged: false, pinched: false
  });
  if (pointers.size > 1) {
    for (const pointer of pointers.values()) pointer.pinched = true;
  }
  drawMarkers();
});
canvas.addEventListener('pointermove', event => {
  const x = event.clientX, y = event.clientY;
  const pointer = pointers.get(event.pointerId);
  if (!pointer) {
    if (event.pointerType !== 'mouse') return;
    const next = vortexAt(x, y);
    if (next === hoveredVortex && !cursor.visible) return;
    hoveredVortex = next;
    cursor.visible = false;
    drawMarkers();
    return;
  }
  if (pointer.pinched) {
    if (pointers.size === 2) {
      const other = Array.from(pointers.values()).find(p => p !== pointer);
      const distance = Math.hypot(x - other.x, y - other.y);
      const previous = Math.hypot(pointer.x - other.x, pointer.y - other.y);
      if (distance > 0 && previous > 0) moveCamera(0, 0, distance / previous);
    }
  } else {
    const dx = x - pointer.startX, dy = y - pointer.startY;
    if (!pointer.dragged && Math.hypot(dx, dy) < 5) return;
    pointer.dragged = true;
    if (pointer.vortex) {
      orbit.checked = false;
      const point = pointer.point;
      const position = camera.unproject(point.x + dx, point.y + dy, point.depth);
      if (Math.hypot(position.x, position.y, position.z) < 2.4) {
        Object.assign(pointer.vortex, position);
        if (preset.value !== 'Custom') setFieldName('Custom');
        if (!running) render();
      }
    } else {
      moveCamera((x - pointer.x) * .008, (y - pointer.y) * .008);
    }
  }
  pointer.x = x;
  pointer.y = y;
});
canvas.addEventListener('pointerup', event => {
  const pointer = pointers.get(event.pointerId);
  pointers.delete(event.pointerId);
  if (!pointer || pointer.pinched || pointer.dragged) return;
  if (pointer.vortex) {
    if (pointer.button === 0) removeVortex(pointer.vortex);
  } else {
    addVortex(pointer.x, pointer.y, pointer.button === 2 ? -selectedDirection : selectedDirection);
  }
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, event => pointers.delete(event.pointerId));
}
canvas.addEventListener('pointerleave', () => { hoveredVortex = null; drawMarkers(); });
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  wake();
  moveCamera(0, 0, Math.exp(-clamp(event.deltaY * (event.deltaMode ? 16 : 1), -160, 160) * .0016));
}, { passive: false });

canvas.addEventListener('focus', () => { cursor.visible = true; drawMarkers(); });
canvas.addEventListener('blur', () => { cursor.visible = false; drawMarkers(); });
canvas.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const key = event.key.toLowerCase();
  const arrows = { arrowleft: [-1,0], arrowright: [1,0], arrowup: [0,-1], arrowdown: [0,1] };
  const turns = { a: [-1,0], d: [1,0], w: [0,-1], s: [0,1] };
  if (!arrows[key] && !turns[key] && ![' ', '+', '=', '-', 'r', 'n', 'c', 'enter', 'delete', 'backspace'].includes(key)) return;
  event.preventDefault();
  hoveredVortex = null;
  cursor.visible = true;
  if (arrows[key]) {
    const step = event.shiftKey ? 4 : 16;
    cursor.selected = null;
    cursor.x = clamp(cursor.x + arrows[key][0] * step, HIT_RADIUS, camera.width - HIT_RADIUS);
    cursor.y = clamp(cursor.y + arrows[key][1] * step, HIT_RADIUS, camera.height - HIT_RADIUS);
    report(`${Math.round(cursor.x / camera.width * 100)}% across, ${Math.round(cursor.y / camera.height * 100)}% down`);
  } else if (turns[key]) {
    moveCamera(turns[key][0] * .09, turns[key][1] * .09);
  } else if (['+', '=', '-'].includes(key)) {
    moveCamera(0, 0, key === '-' ? 1 / 1.12 : 1.12);
  } else if (!event.repeat) {
    if (key === ' ') togglePlayback();
    if (key === 'r') resetCamera();
    if (key === 'c') setDirection(-selectedDirection);
    if (key === 'enter') addVortex(cursor.x, cursor.y, selectedDirection);
    if (key === 'delete' || key === 'backspace') removeVortex(cursor.selected || vortexAt(cursor.x, cursor.y));
    if (key === 'n') {
      if (!vortices.length) { report('No cores. Press Enter to add one.'); return; }
      const index = (vortices.indexOf(cursor.selected) + 1) % vortices.length;
      cursor.selected = vortices[index];
      report(`Core ${index + 1} of ${vortices.length} · Delete to remove`);
    }
  }
  drawMarkers();
});

function setIdle(value) {
  idle = value;
  document.body.dataset.idle = String(idle);
  drawMarkers();
}
function wake() {
  clearTimeout(idleTimer);
  if (idle) setIdle(false);
  if (!immersive || panelBody.open) return;
  idleTimer = setTimeout(() => {
    if (!panelBody.open && !pointers.size && !document.activeElement?.matches(':focus-visible')) setIdle(true);
  }, 3000);
}
function setView(enabled) {
  immersive = enabled;
  view.setAttribute('aria-pressed', String(immersive));
  labelButton(view, enabled ? 'Leave immersive view' : 'Immersive view');
  report(enabled ? 'Controls fade in 3 seconds. Move or tap to show them.' : '');
  if (enabled) view.blur();
  wake();
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    report('Fullscreen unavailable. Use the eye to hide controls.', true);
  }
}
function exportArt() {
  const output = document.createElement('canvas');
  const { width, height } = camera;
  const pixels = width < 680 ? 4400000 : 7000000;
  const scale = Math.min(4096 / Math.max(width, height), Math.sqrt(pixels / (width * height)));
  output.width = Math.max(1, Math.round(width * scale));
  output.height = Math.max(1, Math.round(height * scale));
  const print = new Camera(output.width, output.height);
  matchView(print);
  const filename = 'vortex-' + palette.value.toLowerCase() + '.png';
  const save = element('save');
  save.disabled = true;
  try {
    new VortexRenderer({ snapshot: true }).render(output.getContext('2d'), print, vortices, palette.value, elapsed);
    output.toBlob(blob => {
      save.disabled = false;
      if (!blob) { report('Could not save the artwork. Try again.', true); return; }
      const link = document.createElement('a');
      link.download = filename;
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }, 'image/png');
  } catch {
    save.disabled = false;
    report('Could not render the artwork at this size.', true);
  }
}
pauseButton.addEventListener('click', togglePlayback);
element('reset').addEventListener('click', () => loadPreset('Random'));
element('home').addEventListener('click', () => { resetCamera(); panelBody.close(); });
element('clockwise').addEventListener('click', () => setDirection(1));
element('counterclockwise').addEventListener('click', () => setDirection(-1));
element('toggle-panel').addEventListener('click', () => panelBody.showModal());
element('close').addEventListener('click', () => panelBody.close());
panelBody.addEventListener('close', wake);
element('save').addEventListener('click', exportArt);
preset.addEventListener('change', () => loadPreset(preset.value));
palette.addEventListener('change', applyPalette);
speed.addEventListener('input', () => { element('rate').textContent = speed.value + '×'; });
showMarkers.addEventListener('change', drawMarkers);
view.addEventListener('click', () => setView(!immersive));
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  labelButton(fullscreen, document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen');
});
for (const type of ['pointermove', 'pointerdown', 'pointerup', 'focusin']) {
  document.addEventListener(type, wake);
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && immersive && !panelBody.open) setView(false);
  else wake();
});
document.addEventListener('visibilitychange', syncAnimation);
motionPreference.addEventListener('change', event => {
  if (event.matches) { running = false; syncAnimation(); }
});
window.addEventListener('resize', resize);
sizeCanvas();
vortices = arrangement('Singularity');
setFieldName('Singularity');
applyPalette();
syncAnimation();
