const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
const html = read('index.html');
const field = read('field.js');
const controls = read('controls.js');
const { Camera, LightField, VortexRenderer, palettes } = new Function(field +
  '\nreturn { Camera, LightField, VortexRenderer, palettes };')();

// Run the browser entry point with the real math, keeping pointer tests
// independent of frame resolution. Pixel rendering is exercised below.
function fixture(width = 1280, height = 800, reducedMotion = false) {
  const frames = new Map(), timers = new Map(), downloads = [];
  const elements = {};
  const listeners = {};
  let frameId = 0, timerId = 0;
  const context = { clearRect() {}, setTransform() {}, beginPath() {}, arc() {}, stroke() {}, fillText() {} };
  const document = {
    hidden: false, activeElement: null, body: { dataset: {} }, fullscreenEnabled: true,
    documentElement: { requestFullscreen() { document.fullscreenElement = this; } },
    exitFullscreen() { document.fullscreenElement = null; },
    addEventListener(name, fn) { listeners[name] = fn; },
    createElement: element, getElementById: id => elements[id]
  };
  const window = {
    innerWidth: width, innerHeight: height, devicePixelRatio: 2,
    matchMedia: () => ({ matches: reducedMotion, addEventListener(name, fn) { listeners.motion = fn; } }),
    addEventListener(name, fn) { listeners[name] = fn; }
  };
  function element(id) {
    return {
      id, dataset: {}, style: {}, attributes: {}, listeners: {},
      getContext: () => context, setPointerCapture() {},
      setAttribute(name, value) { this.attributes[name] = value; },
      addEventListener(name, fn) { this.listeners[name] = fn; },
      emit(name, event = {}) { this.listeners[name]?.(event); },
      focus() { document.activeElement = this; this.emit('focus'); },
      blur() { document.activeElement = null; this.emit('blur'); },
      matches() { return false; },
      showModal() { this.open = true; }, close() { this.open = false; this.emit('close'); },
      click() { downloads.push(this.download); }, toBlob(fn) { fn({}); }
    };
  }
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) elements[match[1]] = element(match[1]);
  elements.palette.value = 'Eclipse';
  elements.speed.value = 1;
  const env = {
    window, document, performance,
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId; },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn) { timers.set(++timerId, fn); return timerId; },
    clearTimeout(id) { timers.delete(id); },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }
  };
  const script = field + '\nVortexRenderer.prototype.render = function() {};\n' + controls + `
    return { camera, cursor, ripples, get vortices() { return vortices; }, vortexAt, arrangement };
  `;
  const scene = new Function(...Object.keys(env), script)(...Object.values(env));
  function pointer(type, x, y, pointerId = 1, button = 0) {
    elements.flow.emit('pointer' + type, { clientX:x, clientY:y, button, pointerId });
  }
  function click(x, y, button = 0) {
    pointer('down', x, y, 1, button);
    pointer('up', x, y, 1, button);
  }
  function key(key, extra = {}) {
    const event = { key, preventDefault() { this.prevented = true; }, ...extra };
    elements.flow.emit('keydown', event);
    return event;
  }
  function tick(time) {
    assert.equal(frames.size, 1);
    const [id, callback] = frames.entries().next().value;
    frames.delete(id);
    callback(time);
  }
  function choose(name) {
    elements.preset.value = name;
    elements.preset.emit('change');
  }
  return { scene, choose, key, pointer, click, tick, frames, timers, downloads, elements, listeners, window, document };
}

test('3D projection inverts at the same depth after zoom, roll and orbit', () => {
  for (const [w, h] of [[1280,800], [390,844], [812,375]]) {
    const camera = new Camera(w, h);
    for (const angle of [0, Math.PI/2, -1.71, Math.PI]) {
      camera.yaw = angle;
      camera.pitch = angle / 2;
      camera.zoom = 1.4;
      camera.update();
      const point = { x: .34, y: -.46, z: .7 };
      const projected = camera.project(point);
      const restored = camera.unproject(projected.x, projected.y, projected.depth);
      for (const axis of ['x','y','z']) assert(Math.abs(point[axis] - restored[axis]) < 1e-12);
    }
  }
});

test('a core occludes distant particles while closer particles cross its face', () => {
  const light = new LightField(40, 40);
  light.core(20, 20, 6, 4, 10, [1,1,1]);
  const index = 4 * (20 * 40 + 20);
  const initial = light.data[index];
  light.add(20, 20, 3, [1,1,1], 1);
  assert.equal(light.data[index], initial);
  light.add(20, 20, 5, [1,1,1], 1);
  assert(light.data[index] > initial + .99);
});

test('renderer produces distinct, finite images from each palette, time and camera angle', () => {
  const app = fixture();
  const renderer = new VortexRenderer();
  const camera = new Camera(208, 144);
  const context = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(image) { this.pixels = image.data; }
  };
  const systems = app.scene.arrangement('Binary');
  function draw(palette, vortices = systems) {
    renderer.render(context, camera, vortices, palette, 0, .25);
    assert(renderer.field.data.every(Number.isFinite));
    return Buffer.from(context.pixels);
  }
  const results = new Set();
  for (const name of Object.keys(palettes)) {
    assert(html.includes(name));
    const bytes = draw(name);
    assert(bytes.some((value, i) => i%4 !== 3 && value > 210));
    results.add(bytes.toString('base64'));
  }
  assert.equal(results.size, 7);
  const original = draw('Eclipse');
  systems[0].clock = 2;
  assert(!draw('Eclipse').equals(original));
  camera.pitch = Math.PI / 2;
  camera.update();
  assert(!draw('Eclipse').equals(original));
  const empty = draw('Eclipse', []);
  const dense = Array.from({ length: 24 }, (_, i) => ({ ...systems[i%2], x: i*.05, size: .12 }));
  assert(!draw('Eclipse', dense).equals(empty));
});

test('all presets and repeated random pairs start in frame on desktop, portrait and landscape', () => {
  for (const [w, h] of [[1280,800], [375,667], [320,568], [812,375]]) {
    const { scene, elements, choose } = fixture(w, h);
    assert.equal(elements.preset.value, 'Singularity');
    for (const [name, count] of Object.entries({ Singularity:1, Trinity:3, Binary:2, Galaxy:5, Infinity:2, Chain:5, Chaos:8 })) {
      choose(name);
      assert.equal(scene.vortices.length, count);
      for (const v of scene.vortices) {
        const p = scene.camera.project(v);
        assert(p.x >= 15 && p.y >= 15 && p.x <= w-15 && p.y <= h-15, name);
      }
    }
    for (let i = 0; i < 30; i++) {
      elements.reset.emit('click');
      const points = scene.vortices.map(v => scene.camera.project(v));
      assert.equal(points.length, 2);
      assert(Math.hypot(points[0].x-points[1].x, points[0].y-points[1].y) > 22);
    }
  }
});

test('camera drags, cancelled gestures and pinch zoom never create or remove cores', () => {
  const { pointer, scene, elements } = fixture(390, 844);
  const { camera } = scene;
  pointer('down', 30, 170);
  pointer('move', 140, 220);
  pointer('up', 140, 220);
  assert.notEqual(camera.yaw, 0);
  pointer('down', 100, 300);
  pointer('down', 240, 300, 2);
  pointer('move', 350, 300, 2);
  pointer('up', 350, 300, 2);
  pointer('up', 100, 300);
  assert(camera.zoom > 1);
  pointer('down', 100, 300);
  pointer('cancel', 100, 300);
  pointer('up', 100, 300);
  assert.equal(scene.vortices.length, 1);
  elements.home.emit('click');
  assert.equal(camera.zoom, 1);
  assert.equal(camera.yaw, 0);
});

test('a dragged core keeps its spatial depth and its position through help and resize', () => {
  const app = fixture();
  app.choose('Trinity');
  const { camera, vortices } = app.scene;
  const { x, y, depth } = camera.project(vortices[1]);
  app.pointer('down', x, y);
  app.pointer('move', x+35, y-70);
  app.pointer('up', x+35, y-70);
  const moved = camera.project(vortices[1]);
  assert(Math.abs(moved.depth - depth) < 1e-10);
  assert(Math.abs(moved.x - x - 35) < 1e-10);
  assert.equal(app.scene.vortexAt(x+35, y-70), vortices[1]);
  const before = JSON.stringify(vortices);
  app.elements['toggle-panel'].emit('click');
  assert(app.elements['panel-body'].open);
  app.elements.close.emit('click');
  app.window.innerWidth = 390;
  app.window.innerHeight = 844;
  app.listeners.resize();
  assert.equal(JSON.stringify(app.scene.vortices), before);
});

test('keyboard can move, add both directions, orbit, select and remove without trapping Tab', () => {
  const { scene, key, elements } = fixture();
  elements.flow.focus();
  const x = scene.cursor.x;
  key('ArrowRight');
  key('ArrowLeft', { shiftKey:true });
  assert.equal(scene.cursor.x, x + 12);
  key('Delete');
  key('Enter');
  key('Enter', { repeat:true });
  assert.equal(scene.vortices.length, 1);
  for (let i = 0; i < 6; i++) key('ArrowRight');
  key('c'); key('Enter');
  assert.deepEqual(scene.vortices.map(v => v.direction), [1,-1]);
  key('d'); key('+');
  assert(scene.camera.zoom > 1 && scene.camera.yaw > 0);
  key('n'); key('Delete'); key('n'); key('Delete');
  assert.equal(scene.vortices.length, 0);
  assert(!key('Tab').prevented && !key('c', {metaKey:true}).prevented);
  assert.match(html, /id="flow" tabindex="0" role="application"/);
});

test('mouse and touch spin, removal, visible limit feedback and palette changes', () => {
  const { elements, click, scene } = fixture();
  click(scene.camera.cx, scene.camera.cy);
  click(250, 250, 2);
  click(650, 390);
  elements.counterclockwise.emit('click');
  click(420, 190);
  assert.deepEqual(scene.vortices.map(v => v.direction), [-1,1,-1]);
  click(250, 250);
  assert.equal(scene.vortices.length, 2);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6 && scene.vortices.length < 24; col++) click(80+col*170, 100+row*140);
  }
  assert.equal(scene.vortices.length, 24);
  click(1150, 320);
  assert.match(elements.announcement.textContent, /Limit reached/);
  assert.equal(elements.announcement.dataset.warning, 'true');
  const before = JSON.stringify(scene.vortices);
  elements.palette.value = 'Aurora';
  elements.palette.emit('change');
  assert.equal(JSON.stringify(scene.vortices), before);
  click(80, 100);
  assert.equal(scene.vortices.length, 23);
});

test('playback is frame-rate independent, respects reduced motion and suspends while hidden', () => {
  for (const fps of [20,30,60,120]) {
    const app = fixture(375,667,true);
    assert.equal(app.frames.size,0);
    app.elements.pause.emit('click');
    app.elements.speed.value = 1.5;
    for(let i=0; i<=fps; i++) app.tick(i*1000/fps);
    assert(Math.abs(app.scene.vortices[0].clock - 1.5) < 1e-9);
    app.document.hidden=true; app.listeners.visibilitychange();
    assert.equal(app.frames.size,0);
    app.document.hidden=false; app.listeners.visibilitychange();
    assert.equal(app.frames.size,1);
    app.listeners.motion({matches:true});
    assert.equal(app.frames.size,0);
    app.elements.reset.emit('click');
    assert.equal(app.frames.size,0);
  }
});

test('immersive view wakes without editing, respects dialog focus and exits on Escape', () => {
  const app = fixture();
  const { elements, timers, listeners, scene } = app;
  elements.view.emit('click');
  for (const fn of [...timers.values()]) fn();
  assert.equal(app.document.body.dataset.idle, 'true');
  app.click(500, 300);
  assert.equal(scene.vortices.length, 1);
  assert.equal(app.document.body.dataset.idle, 'false');
  elements['toggle-panel'].emit('click');
  for (const fn of [...timers.values()]) fn();
  assert.equal(app.document.body.dataset.idle, 'false');
  elements.close.emit('click');
  listeners.keydown({ key: 'Escape' });
  assert.equal(elements.view.attributes['aria-pressed'], 'false');
  elements.fullscreen.emit('click');
  listeners.fullscreenchange();
  assert.equal(elements.fullscreen.title, 'Exit fullscreen');
  elements.fullscreen.emit('click');
  assert.equal(app.document.fullscreenElement, null);
});

test('ambient flow, orbit, edit effects and export preserve control of the field', () => {
  const { elements, scene, tick, click, downloads, choose } = fixture(390,844);
  choose('Binary');
  elements.ambient.checked = true;
  elements.orbit.checked = true;
  tick(0);
  tick(50);
  assert(scene.camera.yaw > 0);
  assert.notEqual(scene.vortices[0].clock, scene.vortices[1].clock);
  click(44, 220);
  assert.equal(elements.preset.value, 'Custom');
  click(44, 220);
  assert.equal(scene.ripples.length, 2);
  for (let time = 100; time <= 700; time += 50) tick(time);
  assert.equal(scene.ripples.length, 0);
  const before = JSON.stringify(scene.vortices);
  elements.save.emit('click');
  assert.deepEqual(downloads, ['vortex-eclipse.png']);
  assert.equal(JSON.stringify(scene.vortices), before);
});
