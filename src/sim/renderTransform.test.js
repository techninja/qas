/**
 * Shared view transform (canvas-first-ui task 8.6): at zoom 1 and pan 0 it is
 * `buildView`'s projection in the 2D and 3D views, and under a Camera it is
 * the Camera's model (`sandboxFieldCamera.js` `worldAt` from the focus).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView } from '#sim/renderView.js';
import { worldAt } from '#pages/sandbox/sandboxFieldCamera.js';
import { screenToWorld, viewTransform, worldToScreen } from '#sim/renderTransform.js';

const CANVAS = { width: 900, height: 500 };
const close = (/** @type {number} */ a, /** @type {number} */ b) =>
  assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('at zoom 1 and pan 0 the transform is buildView project/unproject, 2D and 3D', () => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 600, pxPerPm: 0.4 });
  SimState.atoms = [
    { id: 1, x: 300, y: 900, z: 120 },
    { id: 2, x: 1500, y: 200, z: -80 },
  ];
  for (const mode of ['ortho', 'persp']) {
    SimState.view = { mode, locality: 1 };
    const v = buildView(CANVAS);
    const xf = viewTransform(CANVAS, v, SimState.view);
    assert.equal(v.atoms.length, 2, mode);
    for (const a of v.atoms) {
      const [sx, sy, s] = worldToScreen(xf, a._wx, a._wy, a._wz);
      [sx, sy, s].forEach((got, i) => close(got, v.project(a._wx, a._wy, a._wz)[i]));
      const want = v.unproject(sx + 13, sy - 7, a._wz);
      screenToWorld(xf, sx + 13, sy - 7, a._wz).forEach((got, i) => close(got, want[i]));
    }
  }
});

test('under a Camera it is the camera model from the focus, inverts, and wraps', () => {
  const view = { ppm: 0.5, box: [2000, 1200, 0], focus: [1000, 600, 0] };
  const cam = { zoom: 2.5, panX: -120, panY: 40 };
  const xf = viewTransform(CANVAS, view, cam);
  const f = { cx: 450, cy: 250, ppm: 0.5 };
  for (const [gx, gy] of [
    [0, 0],
    [450, 250],
    [800, 77],
  ]) {
    const [wx, wy] = worldAt(cam, gx, gy, f);
    const [x, y] = screenToWorld(xf, gx, gy);
    close(x, 1000 + wx);
    close(y, 600 + wy);
    const [sx, sy] = worldToScreen(xf, x, y);
    close(sx, gx);
    close(sy, gy);
  }
  const [x, y] = screenToWorld(viewTransform(CANVAS, view), 450 + 0.5 * 2300, 250 - 0.5 * 700);
  close(x, 1300); // 3300 pm wraps to 1300
  close(y, 1100); // −100 pm wraps to 1100
});
