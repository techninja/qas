/**
 * Camera gestures (canvas-first-ui task 8.7): pan and zoom math, zoom about
 * the gesture focus, zoom clamping, the begin/update/end entry points, and
 * that no gesture posts a Command or changes anything but the view settings.
 * **Validates: Requirements 9.1, 9.2, 9.5, 22.1**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import * as cam from '#pages/sandbox/sandboxFieldCamera.js';

const F = { cx: 500, cy: 300, ppm: 0.5 };
const CANVAS = { width: 1000, height: 600 };
const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-6, `${a} ≉ ${b}`); // pm: ≪ 1 px
const closePt = (p, q) => (close(p[0], q[0]), close(p[1], q[1]));
const at = (c, x, y) => cam.worldAt(c, x, y, F);
const viewCam = () => cam.cameraOf(SimState.view);

beforeEach(() => {
  SimState.pxPerPm = F.ppm;
  SimState.view = { mode: 'ortho', locality: 1 };
});
test('pan moves the view by delta / (ppm·zoom) pm; zoom shifts the pan about the focus', () => {
  const c0 = { zoom: 2, panX: 10, panY: -4 };
  const c1 = cam.panBy(c0, 30, -20, 0.5);
  assert.deepEqual(c1, { zoom: 2, panX: -20, panY: 16 });
  closePt(at(c1, 130, 80), at(c0, 100, 100)); // the world under the finger follows it (9.1)
  assert.deepEqual(cam.panBy(c0, NaN, 1, 0.5), c0);
  // 200 px right of centre is 400 pm at zoom 1 and 200 pm at zoom 2: pan +200.
  const z = cam.zoomAbout({ zoom: 1, panX: 0, panY: 0 }, 2, 700, 300, F);
  assert.deepEqual(z, { zoom: 2, panX: 200, panY: 0 });
  const centre = cam.zoomAbout({ zoom: 1, panX: 5, panY: 6 }, 3, 500, 300, F);
  assert.deepEqual(centre, { zoom: 3, panX: 5, panY: 6 });
});
const num = (min, max) => fc.double({ min, max, noNaN: true });
const pan = num(-5000, 5000);
const camArb = fc.record({ zoom: num(cam.ZOOM_MIN, cam.ZOOM_MAX), panX: pan, panY: pan });
const frameArb = fc.record({ cx: num(50, 2000), cy: num(50, 2000), ppm: num(0.05, 5) });
test('the world point under the zoom focus stays put for any camera, frame, focus and factor (22.1)', () => {
  fc.assert(
    fc.property(camArb, frameArb, num(0, 4000), num(0, 4000), num(0.01, 100), (c, f, gx, gy, k) => {
      const before = cam.worldAt(c, gx, gy, f);
      const z = cam.zoomAbout(c, k, gx, gy, f);
      assert.equal(z.zoom, cam.clampZoom(c.zoom * k));
      closePt(cam.worldAt(z, gx, gy, f), before);
      // A pinch whose midpoint stays still is a zoom about that midpoint.
      const g = { x: gx, y: gy };
      closePt(cam.worldAt(cam.pinchCamera(c, g, 100, g, 100 * k, f), gx, gy, f), before);
    }),
    { numRuns: 300 },
  );
});
test('pinchCamera zooms by the spread ratio and carries the start midpoint to the new one (9.2)', () => {
  const c0 = { zoom: 1, panX: 0, panY: 0 };
  const g0 = { x: 400, y: 200 };
  const g1 = { x: 450, y: 260 };
  const p = cam.pinchCamera(c0, g0, 100, g1, 250, F);
  close(p.zoom, 2.5);
  closePt(at(p, g1.x, g1.y), at(c0, g0.x, g0.y));
  assert.deepEqual(cam.pinchCamera(c0, g0, 0, g0, 50, F), c0); // no start spread: no zoom
});
test('the zoom is clamped to [ZOOM_MIN, ZOOM_MAX] and the focus still holds at a bound', () => {
  const { ZOOM_MIN: lo, ZOOM_MAX: hi } = cam;
  const zs = [100, 0, -Infinity, Infinity, NaN, undefined, 3].map(cam.clampZoom);
  assert.deepEqual(zs, [hi, lo, lo, hi, 1, 1, 3]);
  const c0 = { zoom: 4, panX: 1, panY: 2 };
  const z = cam.zoomAbout(c0, 1e6, 900, 50, F);
  assert.equal(z.zoom, hi);
  closePt(at(z, 900, 50), at(c0, 900, 50));
  for (const k of [0, -2, NaN, Infinity]) assert.deepEqual(cam.zoomAbout(c0, k, 9, 5, F), c0);
  assert.deepEqual(cam.cameraOf({ zoom: 99, panX: NaN }), { zoom: hi, panX: 0, panY: 0 });
});
test('wheel: down zooms out, up zooms in, lines scale by 16 px, about the cursor', () => {
  assert.ok(cam.wheelFactor(100) < 1 && cam.wheelFactor(-100) > 1);
  close(cam.wheelFactor(100) * cam.wheelFactor(-100), 1);
  close(cam.wheelFactor(3, 1), cam.wheelFactor(48, 0));
  close(cam.wheelFactor(1e9), cam.wheelFactor(500));
  assert.equal(cam.wheelFactor(NaN), 1);
  const c0 = { zoom: 1, panX: 0, panY: 0 };
  const w = cam.wheelZoom(c0, -100, 0, 820, 140, F);
  close(w.zoom, Math.exp(0.15));
  closePt(at(w, 820, 140), at(c0, 820, 140));
});
test('one finger pans, a second pinches, lifting one keeps panning without a jump', () => {
  cam.cameraBegin(1, { x: 100, y: 100 });
  assert.equal(cam.cameraHas(1), true);
  assert.equal(cam.cameraUpdate(1, { x: 150, y: 80 }, CANVAS), true);
  assert.deepEqual(SimState.view, { mode: 'ortho', locality: 1, zoom: 1, panX: -100, panY: 40 });
  cam.cameraBegin(2, { x: 250, y: 80 }); // spread 100 about (200, 80)
  const under = at(viewCam(), 200, 80);
  cam.cameraUpdate(2, { x: 350, y: 80 }, CANVAS); // spread 200 about (250, 80)
  assert.equal(SimState.view.zoom, 2);
  closePt(at(viewCam(), 250, 80), under);
  assert.equal(cam.cameraUpdate(3, { x: 0, y: 0 }, CANVAS), false); // not a camera pointer
  cam.cameraEnd(1);
  const still = { ...SimState.view };
  cam.cameraUpdate(2, { x: 350, y: 80 }, CANVAS);
  assert.deepEqual(SimState.view, still);
  cam.cameraUpdate(2, { x: 360, y: 80 }, CANVAS);
  close(SimState.view.panX, still.panX - 10 / (F.ppm * 2));
  cam.cameraEnd(2);
  assert.equal(cam.cameraHas(2), false);
});
test('no gesture posts a Command or changes any SimState field but the view', () => {
  const posted = [];
  bridge.client = createSimClient({ post: (m) => posted.push(m), on: () => {} }, { shared: false });
  SimState.atoms = [{ id: 1, x: 10, y: 20, z: 0, vx: 1, vy: 0, mass: 1 }];
  SimState.bonds = [{ a: 1, b: 2 }];
  const sim = () => structuredClone({ ...SimState, view: null });
  const start = sim();
  try {
    cam.cameraBegin(7, { x: 0, y: 0 });
    cam.cameraUpdate(7, { x: 40, y: 9 }, CANVAS);
    cam.cameraBegin(8, { x: 90, y: 9 });
    cam.cameraUpdate(8, { x: 300, y: 50 }, CANVAS);
    cam.cameraEnd(7);
    cam.cameraEnd(8);
    cam.cameraWheel({ deltaY: -120 }, { x: 300, y: 200 }, CANVAS);
  } finally {
    bridge.client = null;
  }
  assert.deepEqual(posted, []);
  assert.deepEqual(sim(), start);
  assert.notEqual(SimState.view.zoom, 1); // the gestures did move the camera
});
test('the camera module reaches no bridge, client, protocol, worker or trap module', () => {
  const self = import.meta.resolve('#pages/sandbox/sandboxFieldCamera.js');
  const seen = new Set();
  const walk = (url) => {
    if (seen.has(url)) return;
    seen.add(url);
    const code = readFileSync(new URL(url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    for (const [, s] of code.matchAll(/(?:from|import)\s*\(?\s*['"]([#.][^'"]*)['"]/g))
      walk(s.startsWith('#') ? import.meta.resolve(s) : new URL(s, url).href);
  };
  walk(self);
  const files = [...seen].map((u) => u.split('/src/')[1]);
  assert.ok(files.includes('sim/renderView.js'), files.join());
  const sends = /wasmBridge|simClient|simProtocol|simWorker|trapTool/;
  for (const f of files) assert.doesNotMatch(f, sends);
  assert.doesNotMatch(readFileSync(new URL(self), 'utf8'), /postMessage|\.send\(/);
});
