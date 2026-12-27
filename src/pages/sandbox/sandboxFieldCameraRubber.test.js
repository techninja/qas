/**
 * The Camera rubber-band in the gestures (canvas-first-ui task 28.4): a pan
 * past the soft limit, a pinch and a wheel out past the Zoom_Fit are
 * resisted while they run and settle to the bounds on release (the wheel
 * once it is quiet); a pointer joining mid-stretch does not jump; the
 * spring-back eases over SETTLE_MS and ends exactly at the bound. No
 * gesture changes anything but the view settings.
 * **Validates: Requirements 36.5, 36.6**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { setLastView } from '#sim/renderPick.js';
import { GHOST_MARGIN_FRAC, fitScale } from '#sim/renderFit.js';
import * as cam from '#pages/sandbox/sandboxFieldCamera.js';
import { WHEEL_IDLE_MS } from '#pages/sandbox/sandboxFieldCameraRubber.js';
import { SETTLE_MS, settleTo, settling } from '#pages/sandbox/sandboxFieldCameraSettle.js';

const CANVAS = { width: 1000, height: 800 };
const FITTED = { zoom: 1, panX: 0, panY: 0 };
const now = () => cam.cameraOf(SimState.view);
const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

beforeEach(() => {
  // A 2000 × 1200 pm box at its Zoom_Fit on a 1000 × 800 canvas: the width limits, no pan room at zoom 1.
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 0, atoms: [], bonds: [] });
  SimState.pxPerPm = fitScale([2000, 1200, 0], GHOST_MARGIN_FRAC, { x: 0, y: 0, w: 1000, h: 800 }, false); // prettier-ignore
  SimState.fitRect = null;
  SimState.view = { mode: 'ortho', locality: 1, ...FITTED };
  setLastView(null);
});

test('a pan past the soft limit is resisted while it runs and springs back on release', () => {
  cam.cameraBegin(1, { x: 500, y: 400 });
  const free = -300 / SimState.pxPerPm; // the pan the finger asks for, pm
  let prev = 0;
  for (let i = 1; i <= 6; i++) {
    cam.cameraUpdate(1, { x: 500 + 50 * i, y: 400 }, CANVAS);
    assert.ok(now().panX < prev, 'still moving with the finger');
    prev = now().panX;
  }
  assert.ok(prev < 0 && prev > free && prev > 0.55 * free, `resisted: ${prev} for ${free}`);
  assert.ok(-prev < (0.25 * 1000) / SimState.pxPerPm, 'never past the span');
  // A second finger lands mid-stretch: no jump; held still, nothing moves.
  const before = now();
  cam.cameraBegin(2, { x: 700, y: 500 });
  cam.cameraUpdate(2, { x: 700, y: 500 }, CANVAS);
  assert.ok(near(now().panX, before.panX) && near(now().zoom, before.zoom), JSON.stringify(now()));
  cam.cameraEnd(2);
  assert.ok(near(now().panX, before.panX), 'lifting the second finger: no jump');
  cam.cameraEnd(1); // node has no animation frames: the settle lands at once
  assert.deepEqual(now(), FITTED);
});

test('a pinch out past the Zoom_Fit is resisted and settles back to it', () => {
  cam.cameraBegin(1, { x: 400, y: 400 });
  cam.cameraBegin(2, { x: 600, y: 400 }); // spread 200
  cam.cameraUpdate(2, { x: 500, y: 400 }, CANVAS); // spread 100 about (450, 400): free zoom 0.5
  const z = now().zoom;
  assert.ok(z > 0.5 && z < 1, `resisted zoom ${z}`);
  cam.cameraUpdate(2, { x: 450, y: 400 }, CANVAS); // spread 50: free zoom 0.25
  assert.ok(now().zoom < z && now().zoom > 0.5, 'further out, still above half the fit');
  cam.cameraUpdate(2, { x: 800, y: 400 }, CANVAS); // spread 400: free zoom 2, past the fit again
  assert.ok(near(now().zoom, 2), `back inside the fit the zoom is free: ${now().zoom}`);
  cam.cameraUpdate(2, { x: 500, y: 400 }, CANVAS);
  cam.cameraEnd(2);
  cam.cameraEnd(1);
  assert.deepEqual(now(), FITTED);
});

test('a wheel out past the Zoom_Fit is resisted and settles once the wheel is quiet', async () => {
  cam.cameraWheel({ deltaY: 400 }, { x: 300, y: 200 }, CANVAS); // free zoom e^−0.6 ≈ 0.55
  const z = now().zoom;
  assert.ok(z > Math.exp(-0.6) && z < 1, `resisted zoom ${z}`);
  cam.cameraWheel({ deltaY: -100 }, { x: 300, y: 200 }, CANVAS);
  assert.ok(now().zoom > z && now().zoom < 1, 'scrolling back in follows from the free zoom');
  await new Promise((r) => setTimeout(r, WHEEL_IDLE_MS + 40));
  assert.deepEqual(now(), FITTED);
  cam.cameraWheel({ deltaY: -200 }, { x: 300, y: 200 }, CANVAS); // zooming in is free, nothing to settle
  assert.ok(near(now().zoom, Math.exp(0.3)));
});

test('the spring-back eases over SETTLE_MS on animation frames and lands exactly on the bound', () => {
  const frames = [];
  const real = performance.now;
  let t = 1000;
  Object.assign(globalThis, { requestAnimationFrame: (cb) => frames.push(cb), cancelAnimationFrame() {} }); // prettier-ignore
  performance.now = () => t;
  try {
    const seen = [];
    settleTo({ zoom: 0.7, panX: -300, panY: 40 }, FITTED, (c) => seen.push(c));
    assert.ok(settling());
    while (frames.length) {
      t += 1000 / 60;
      frames.shift()();
    }
    assert.ok(!settling());
    assert.deepEqual(seen.at(-1), FITTED);
    const n = Math.ceil(SETTLE_MS / (1000 / 60));
    assert.ok(seen.length >= n - 1 && seen.length <= n + 1, `${seen.length} frames`);
    for (let i = 1; i < seen.length; i++) {
      assert.ok(seen[i].zoom >= seen[i - 1].zoom && seen[i].panX >= seen[i - 1].panX, 'monotone');
    }
    const half = seen[Math.floor(seen.length / 2)];
    assert.ok(half.panX > -300 / 8, 'ease-out: most of the way back by half time');
  } finally {
    performance.now = real;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  }
});
