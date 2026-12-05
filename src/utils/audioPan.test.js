/**
 * Spatial and focus attenuation (task 17.4) in views built by the renderer's
 * own `buildView`: the pan is in [−1, 1], follows the drawn screen x and is
 * non-decreasing in it; the attenuation is in [0, 1], full at the Camera
 * focus and non-increasing with the distance from it; the Selection's events
 * get a bounded emphasis and the top proximity.
 *
 * **Validates: Requirements 23.10, 23.17**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView } from '#sim/renderView.js';
import { screenToWorld } from '#sim/renderTransform.js';
import * as P from './audioPan.js';
import { CANVAS, atomsAt, close, ev, monotone, resetScene } from './audioPanKit.js';

const { attenuation, focusGain, panOf, placeEvents, selectionIds } = P;

beforeEach(resetScene);

test('the pan is in [−1, 1], non-decreasing in screen x, and the renderer’s drawn x', () => {
  const pans = [];
  for (let sx = -3000; sx <= 4000; sx += 37) pans.push(panOf(sx, 500));
  assert.ok(pans.every((p) => p >= -1 && p <= 1));
  monotone(pans, 1, 'pan');
  const edges = [panOf(500, 500), panOf(0, 500), panOf(1000, 500)];
  assert.deepEqual(edges, [0, -P.PAN_SPREAD, P.PAN_SPREAD]);
  assert.deepEqual([panOf(NaN, 500), panOf(300, 0)], [0, 0]);
  for (const mode of ['ortho', 'persp']) {
    SimState.view = { mode, locality: 1, zoom: 1.7, panX: 300, panY: -120 };
    const row = Array.from({ length: 60 }, (_, i) => ev(i * 40, 700, 300));
    SimState.atoms = atomsAt(row);
    const view = buildView(CANVAS);
    const { spots } = placeEvents(row, view);
    monotone(
      row.map((e) => spots.get(e).pan),
      1,
      `${mode} pan along x`,
    );
    assert.ok(view.byId.size > 10, `${mode}: the renderer draws the row`);
    row.forEach((e, i) => {
      const drawn = view.byId.get(i + 1);
      if (drawn) assert.equal(spots.get(e).sx, drawn._sx, `${mode}: the drawn screen x`);
    });
  }
});

test('the attenuation is in [0, 1], 1 at the Camera focus, non-increasing with distance from it', () => {
  for (const dim of [0, 0.35, 0.85, 1, NaN, -1, 2]) {
    const a = Array.from({ length: 400 }, (_, i) => attenuation(i * 0.05, dim));
    assert.ok(a.every((v) => v >= 0 && v <= 1));
    monotone(a, -1, `dim ${dim}`);
  }
  assert.deepEqual([focusGain(0), focusGain(P.FOCUS_HALF), focusGain(Infinity)], [1, 0.5, 0]);
  SimState.view = { mode: 'ortho', locality: 1, zoom: 2, panX: -250, panY: 140 };
  const view = buildView(CANVAS);
  const [fx, fy] = screenToWorld(view.xf, view.xf.cx, view.xf.cy); // the Camera focus
  for (const [ux, uy] of [
    [1, 0],
    [0, -1],
    [0.8, -0.6],
  ]) {
    const walk = Array.from({ length: 36 }, (_, i) => ev(fx + ux * i * 25, fy + uy * i * 25));
    const { spots } = placeEvents(walk, view);
    const gains = walk.map((e) => spots.get(e).gain);
    monotone(gains, -1, `walk ${ux},${uy}`);
    assert.deepEqual([gains[0], spots.get(walk[0]).proximity], [1, 1], 'in focus: full');
    assert.ok(gains.at(-1) < 0.5 && gains.at(-1) > 0, 'off the canvas: quiet, not silent');
  }
});

test('the Selection’s events get a bounded emphasis and the top proximity', () => {
  assert.ok(P.SELECT_BOOST > 1 && P.SELECT_BOOST <= 2, 'gentle: at most +6 dB');
  const sel = selectionIds({ selectedMoleculeIds: new Set([4, 5, 6]), selectedAtomId: 4 });
  assert.deepEqual([...sel], [4, 5, 6]);
  assert.deepEqual([...selectionIds({ selectedMoleculeIds: new Set(), selectedAtomId: 9 })], [9]);
  assert.equal(selectionIds(SimState).size, 0);
  SimState.view = { mode: 'persp', locality: 1, slabDepth: 0, slabThickness: 400 };
  const view = buildView(CANVAS);
  for (const [x, y, z] of [
    [1200, 800, 0],
    [300, 200, 900],
    [2000, 1500, -700],
  ]) {
    const [mine, other] = [ev(x, y, z, [5, 11]), ev(x, y, z, [12, 13])];
    const { spots } = placeEvents([mine, other], view, sel);
    const [m, o] = [spots.get(mine), spots.get(other)];
    close(m.gain, o.gain * P.SELECT_BOOST);
    assert.ok(m.gain <= P.SELECT_BOOST && m.gain > o.gain && o.gain <= 1);
    assert.deepEqual([m.selected, o.selected, m.proximity, m.pan], [true, false, 1, o.pan]);
  }
  const mine = ev(10, 10, 0, [4]);
  const { spots, muted } = placeEvents([mine, ev(20, 20)], null, sel);
  const centred = { placed: false, sx: NaN, pan: 0, gain: P.SELECT_BOOST, proximity: 1 };
  assert.deepEqual([spots.get(mine), muted], [{ ...centred, selected: true }, 0], 'no view yet');
});
