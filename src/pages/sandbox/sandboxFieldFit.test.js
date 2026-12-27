/**
 * The refit and Fit_View (canvas-first-ui task 28.4): a refit writes the
 * Fit_Rect and the Zoom_Fit scale and moves the Camera by the refit rule; the
 * page's first fit keeps a restored zoom; a refit during a gesture re-bases
 * it; a degenerate canvas or box keeps the last fit; a scene load frames at
 * the Zoom_Fit (a user load) or keeps and settles the Camera (the boot load).
 * **Validates: Requirements 36.8, 36.12, 36.13, 36.14, 36.16**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { setLastView } from '#sim/renderPick.js';
import { GHOST_MARGIN_FRAC as M, fitScale } from '#sim/renderFit.js';
import * as cam from '#pages/sandbox/sandboxFieldCamera.js';
import { fitScene, fitView, refit } from '#pages/sandbox/sandboxFieldFit.js';

const LAND = { width: 1024, height: 768 };
const PORTRAIT = { width: 768, height: 1024 };
const fit = (c, persp = false) =>
  fitScale([2000, 1200, 400], M, { x: 0, y: 0, w: c.width, h: c.height }, persp);
const now = () => cam.cameraOf(SimState.view);
const close = (a, b) =>
  assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

beforeEach(() => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 400, atoms: [], bonds: [] });
  Object.assign(SimState, { pxPerPm: 0.56, fitRect: null });
  SimState.view = { mode: 'ortho', locality: 1, zoom: 1, panX: 0, panY: 0 };
  setLastView(null);
});

test('the first fit sets the scale and keeps a restored zoom; later refits apply the refit rule', () => {
  SimState.view = { ...SimState.view, zoom: 2, panX: 100 };
  assert.equal(refit(LAND), true);
  assert.deepEqual(SimState.fitRect, { x: 0, y: 0, w: 1024, h: 768 });
  assert.equal(SimState.pxPerPm, fit(LAND));
  assert.deepEqual(now(), { zoom: 2, panX: 100, panY: 0 }, '"times the fit" is kept');
  // A rotation to portrait: the drawn scale and the centre point are kept.
  refit(PORTRAIT);
  close(now().zoom, (2 * fit(LAND)) / fit(PORTRAIT));
  assert.equal(now().panX, 100);
  assert.equal(refit(PORTRAIT), true);
  close(now().zoom, (2 * fit(LAND)) / fit(PORTRAIT)); // an unchanged fit changes nothing
  // A fitted view re-fits on the next rotation; the 2D/3D switch re-fits too.
  fitView();
  refit(LAND);
  assert.deepEqual(now(), { zoom: 1, panX: 0, panY: 0 });
  SimState.view.mode = 'persp';
  refit(LAND);
  assert.equal(SimState.pxPerPm, fit(LAND, true));
  assert.deepEqual(now(), { zoom: 1, panX: 0, panY: 0 });
});

test('a degenerate canvas or box keeps the last fit', () => {
  refit(LAND);
  const kept = [SimState.pxPerPm, SimState.fitRect];
  assert.equal(refit({ width: 0, height: 768 }), false);
  assert.equal(refit(null), false);
  SimState.domainW = 0;
  assert.equal(refit(PORTRAIT), false);
  assert.deepEqual([SimState.pxPerPm, SimState.fitRect], kept);
});

test('a refit during a camera gesture re-bases it: the next move does not jump back', () => {
  refit(LAND);
  SimState.view.zoom = 3;
  cam.cameraBegin(1, { x: 500, y: 400 });
  cam.cameraUpdate(1, { x: 520, y: 400 }, LAND);
  const mid = now();
  refit(PORTRAIT); // the canvas rotates under the finger
  const after = now();
  close(after.zoom, (3 * fit(LAND)) / fit(PORTRAIT));
  assert.equal(after.panX, mid.panX);
  cam.cameraUpdate(1, { x: 520, y: 400 }, PORTRAIT); // the finger has not moved since
  close(now().panX, after.panX);
  close(now().zoom, after.zoom);
  cam.cameraEnd(1);
});

test('a scene load frames at the Zoom_Fit when the user loads it, else keeps and settles the Camera', () => {
  refit(LAND);
  Object.assign(SimState.view, { zoom: 2.5, panX: 9e3, panY: -40 });
  Object.assign(SimState, { domainW: 2400, domainH: 2400, domainDepth: 2400 }); // a new box
  assert.equal(fitScene(LAND), true); // the boot load: the restored zoom kept, the pan clamped
  close(SimState.pxPerPm, fitScale([2400, 2400, 2400], M, SimState.fitRect, false));
  assert.equal(now().zoom, 2.5);
  assert.ok(now().panX < 9e3 && now().panX > 0, `the pan is clamped: ${now().panX}`);
  assert.equal(fitScene(LAND, true), true); // a Lab_Gallery load or a reset
  assert.deepEqual(now(), { zoom: 1, panX: 0, panY: 0 });
  SimState.domainH = NaN;
  assert.equal(fitScene(LAND, true), false);
});
