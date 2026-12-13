import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createView } from '../game/mesh-view.mjs';
import { STATIONS, movement, newRun, step } from '../game/simulation.mjs';

// Exercise the same scene and projections used by WebGL on headless CI.
function testView(width, height) {
  let image;
  const surface = {
    createImageData(w, h) { return { width:w, height:h, data:new Uint8ClampedArray(4*w*h) }; },
    putImageData(buffer) { image = buffer; }
  };
  const view = createView({ getContext: kind => kind === '2d' ? surface : null });
  view.size(width, height, 1);
  return {
    view,
    visible(x, y) { return image.data[(y*image.width+x)*4+3] > 0; }
  };
}

test('the hangar fits the skiff and both navigation lights in portrait and landscape', () => {
  for (const [w,h] of [[240,320],[390,330],[630,370]]) {
    const {view,visible} = testView(w,h);
    for (const t of [0,3,9,15]) {
      const {anchors} = view.dock(t,Math.cos(t),Math.sin(t));
      for (const {x,y} of anchors) assert.ok(x>0 && x<w && y>0 && y<h);
      for (let y=0; y<h; y++) assert.ok(!visible(0,y) && !visible(w-1,y));
      for (let x=0; x<w; x++) assert.ok(!visible(x,0) && !visible(x,h-1));
    }
  }
});

test('projected player centers stay on the simulation at all flight band corners', () => {
  const {view,visible} = testView(360,640);
  for (const x of [-1,1]) for (const y of [-1,1]) {
    const run = newRun(72);
    for (let i=0;i<90;i++) step(run,movement(x,y,true));
    view.flight(run,[],1/60);
    assert.ok(visible(run.x, run.y));
  }
});

test('rendering each station leaves replay state intact through the boss and combined hazards', () => {
  const {view,visible} = testView(360,640);
  const samples = [300,580,1020,650,1290,476,729,621];
  assert.equal(samples.length,STATIONS.length);
  for (const [i,ticks] of samples.entries()) {
    const run = newRun(345);
    run.station = i;
    for (let j=0;j<ticks;j++) {
      const target=run.boss?.targetX ?? (run.route && run.tick>=run.route.start+run.route.wait ? run.route.to : run.x);
      step(run,movement((target-run.x)/4,0,true));
    }
    assert.equal(run.tick,ticks);
    if (i===4) assert.ok(run.boss);
    if (i===7) {
      assert.ok(run.threats.some(e => e.kind==='well'));
      assert.ok(run.threats.some(e => e.kind==='nova'));
    }
    const snapshot = structuredClone(run);
    view.flight(run,[],1/60);
    assert.deepEqual(run,snapshot);
    assert.ok(visible(Math.round(run.x),Math.round(run.y)));
  }
});
