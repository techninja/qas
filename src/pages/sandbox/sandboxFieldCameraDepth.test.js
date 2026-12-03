/**
 * Camera gestures in the 3D view (canvas-first-ui task 14.2): a two-finger
 * parallel vertical drag moves the Focal_Slab and a pinch still zooms, the
 * 2D view keeps the pinch, Shift/Alt+wheel moves the depth in 3D only, pan
 * and zoom hold the slab plane under the pointer, and no depth gesture posts
 * a Command or changes anything but the view settings.
 * **Validates: Requirements 9.2, 9.3, 20.4, 22.1**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView, lastView } from '#sim/renderView.js';
import { setLastView } from '#sim/renderPick.js';
import { screenToWorld } from '#sim/renderTransform.js';
import { DEPTH_WHEEL_SPAN_PX, depthByDrag } from '#sim/focalDepth.js';
import * as cam from '#pages/sandbox/sandboxFieldCamera.js';

const CANVAS = { width: 1000, height: 600 };
const D = 2000;
const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-6, `${a} ≉ ${b}`);
const CAM0 = { zoom: 1, panX: 0, panY: 0 };
const camNow = () => cam.cameraOf(SimState.view);

beforeEach(() => {
  Object.assign(SimState, { domainW: 2400, domainH: 1600, domainDepth: D, pxPerPm: 0.5 });
  Object.assign(SimState, { atoms: [], bonds: [], selectedAtomId: null });
  SimState.view = { mode: 'persp', locality: 1, ...CAM0, slabDepth: 0, slabThickness: 400 };
  setLastView(null);
});

/** Two fingers down at a and b, then `steps` interleaved moves of da and db each, then up. */
function twoFingers(a, b, da, db, steps = 10) {
  cam.cameraBegin(1, a);
  cam.cameraBegin(2, b);
  for (let i = 1; i <= steps; i++) {
    cam.cameraUpdate(1, { x: a.x + da[0] * i, y: a.y + da[1] * i }, CANVAS);
    cam.cameraUpdate(2, { x: b.x + db[0] * i, y: b.y + db[1] * i }, CANVAS);
  }
  cam.cameraEnd(1);
  cam.cameraEnd(2);
}

test('3D: two fingers dragged down together move the slab deeper; the camera stays', () => {
  cam.cameraBegin(1, { x: 300, y: 300 });
  cam.cameraBegin(2, { x: 420, y: 300 });
  cam.cameraUpdate(1, { x: 301, y: 306 }, CANVAS); // under the decision threshold: nothing yet
  assert.deepEqual([camNow(), SimState.view.slabDepth], [CAM0, 0]);
  cam.cameraEnd(1);
  cam.cameraEnd(2);
  twoFingers({ x: 300, y: 300 }, { x: 420, y: 300 }, [0, 4], [0.2, 4]);
  assert.deepEqual(camNow(), CAM0, 'no zoom, no pan');
  close(SimState.view.slabDepth, depthByDrag(0, 40, D, CANVAS.height)); // the midpoint moved 40 px
  assert.ok(SimState.view.slabDepth < 0, 'down = deeper');
  twoFingers({ x: 300, y: 300 }, { x: 420, y: 300 }, [0, -8], [0, -8], 50);
  assert.equal(SimState.view.slabDepth, D / 2, 'a long drag up stops at the front face');
});

test('3D: a pinch still zooms about its midpoint; 2D: two fingers moving down pan, as before', () => {
  twoFingers({ x: 400, y: 300 }, { x: 500, y: 300 }, [-5, 0], [5, 0]); // spread 100 → 200
  close(SimState.view.zoom, 2);
  assert.equal(SimState.view.slabDepth, 0, 'the slab did not move');

  SimState.view = { mode: 'ortho', locality: 1, ...CAM0, slabDepth: 0 };
  twoFingers({ x: 300, y: 300 }, { x: 420, y: 300 }, [0, 4], [0, 4]);
  assert.deepEqual(camNow(), { zoom: 1, panX: 0, panY: -40 / SimState.pxPerPm });
  assert.equal(SimState.view.slabDepth, 0, '2D has no depth gesture');
});

test('wheel: Shift or Alt moves the depth in 3D; a plain wheel zooms; 2D and a flat box always zoom', () => {
  const p = { x: 700, y: 200 };
  cam.cameraWheel({ deltaY: 100, shiftKey: true }, p, CANVAS);
  close(SimState.view.slabDepth, (-100 * D) / DEPTH_WHEEL_SPAN_PX);
  cam.cameraWheel({ deltaY: -300, altKey: true }, p, CANVAS);
  close(SimState.view.slabDepth, (200 * D) / DEPTH_WHEEL_SPAN_PX);
  assert.deepEqual(camNow(), CAM0, 'the depth wheel does not zoom');
  cam.cameraWheel({ deltaY: -100 }, p, CANVAS);
  assert.ok(SimState.view.zoom > 1, 'a plain wheel zooms in');
  close(SimState.view.slabDepth, (200 * D) / DEPTH_WHEEL_SPAN_PX);

  for (const flat of [{ mode: 'ortho' }, { mode: 'persp', depth: 0 }]) {
    SimState.view = { mode: flat.mode, locality: 1, ...CAM0, slabDepth: 0 };
    SimState.domainDepth = flat.depth ?? D;
    cam.cameraWheel({ deltaY: -100, shiftKey: true }, p, CANVAS);
    assert.ok(SimState.view.zoom > 1, `${JSON.stringify(flat)}: Shift+wheel zooms`);
    assert.equal(SimState.view.slabDepth, 0);
  }
});

test('3D: pan and wheel zoom hold the world on the Focal_Slab plane under the pointer', () => {
  SimState.view.slabDepth = 700; // in front of the view focus: drawn larger than the midplane
  buildView(CANVAS);
  const z = 700;
  const under = (p) => screenToWorld(lastView().xf, p.x, p.y, z);
  assert.ok(cam.cameraFrame(CANVAS).ppm > SimState.pxPerPm, 'the slab plane is magnified');
  const g = { x: 820, y: 140 };
  const before = under(g);
  cam.cameraWheel({ deltaY: -200 }, g, CANVAS);
  buildView(CANVAS);
  under(g).forEach((v, i) => close(v, before[i]));

  const [p0, p1] = [
    { x: 500, y: 300 },
    { x: 560, y: 260 },
  ];
  const grabbed = under(p0);
  cam.cameraBegin(5, p0);
  cam.cameraUpdate(5, p1, CANVAS);
  cam.cameraEnd(5);
  buildView(CANVAS);
  under(p1).forEach((v, i) => close(v, grabbed[i]));
});

test('3D depth gestures post no Command and change no SimState field but the view', () => {
  const posted = [];
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  SimState.atoms = [{ id: 1, x: 10, y: 20, z: 0, vx: 1, vy: 0, mass: 1 }];
  SimState.bonds = [{ a: 1, b: 2 }];
  const sim = () => structuredClone({ ...SimState, view: null });
  const start = sim();
  try {
    twoFingers({ x: 300, y: 300 }, { x: 420, y: 300 }, [0, 5], [0, 5]);
    twoFingers({ x: 400, y: 300 }, { x: 500, y: 300 }, [-5, 0], [5, 0]);
    cam.cameraWheel({ deltaY: 120, shiftKey: true }, { x: 300, y: 200 }, CANVAS);
    cam.cameraWheel({ deltaY: -120, altKey: true }, { x: 300, y: 200 }, CANVAS);
    cam.cameraWheel({ deltaY: -120 }, { x: 300, y: 200 }, CANVAS);
  } finally {
    bridge.client = null;
  }
  assert.deepEqual(posted, []);
  assert.deepEqual(sim(), start);
  assert.notEqual(SimState.view.slabDepth, 0); // the gestures did move the slab
  assert.notEqual(SimState.view.zoom, 1); // and the camera
});
