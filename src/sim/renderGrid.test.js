/**
 * Adaptive_Grid geometry (canvas-first-ui task 28.2; design §28): the 1-2-5
 * ladder, the Grid_Level that keeps the minor spacing in the Readable_Band
 * at every zoom with a continuous cross-fade weight in [0, 1], the clamps,
 * and world-anchored lines (major every fifth) placed by the built view's
 * `project` under any pan and zoom, at the Focal_Slab depth in 3D.
 * **Validates: Requirements 35.1, 35.2, 35.3, 35.6, 35.8**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { buildView } from '#sim/renderView.js';
import { perspScale } from '#sim/renderTransform.js';
import * as G from '#sim/renderGrid.js';

const CANVAS = { width: 1000, height: 640 };
const EPS = 1e-9;
/** worldPerPx log-spaced over 0.05 … 2000 pm/px: grid steps 2 pm … 80 nm. */
const SWEEP = Array.from({ length: 4001 }, (_, i) => 0.05 * 40000 ** (i / 4000));
const inBand = (px) => px >= G.READABLE_BAND.min - EPS && px <= G.READABLE_BAND.max + EPS;

beforeEach(() => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 900, pxPerPm: 0.42 });
  SimState.atoms = [{ id: 1, symbol: 'O', x: 1000, y: 600, z: 0 }];
  SimState.view = { mode: 'ortho', locality: 1 };
});

test('the 1-2-5 ladder and the smallest step at least x', () => {
  const steps = Array.from({ length: 10 }, (_, n) => G.gridStep(n));
  assert.deepEqual(steps, [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]);
  for (const [x, n] of [
    [1, 0],
    [1.5, 1],
    [2, 1],
    [2.0001, 2],
    [999, 9],
    [1000, 9],
    [1001, 10],
  ])
    assert.equal(G.stepIndexAtLeast(x), n, `x = ${x}`);
});

test('the chosen Grid_Level keeps the minor spacing in the Readable_Band at every zoom', () => {
  for (const wpp of SWEEP) {
    const lv = G.gridLevels(wpp);
    assert.ok(lv.t >= 0 && lv.t <= 1, `t ${lv.t} in [0, 1] at ${wpp}`);
    assert.ok(inBand(lv.level / wpp), `level ${lv.level} pm at ${lv.level / wpp} px`);
    // Every level drawn with any weight is in the band too, and the pair is adjacent.
    if (lv.t > 0) assert.ok(inBand(lv.fine / wpp) && inBand(lv.coarse / wpp), `pair at ${wpp}`);
    const n = Math.min(G.stepIndexAtLeast(lv.fine) + 1, G.LADDER.max); // the ladder's top clamps
    assert.equal(lv.coarse, G.gridStep(n));
    assert.equal(lv.level, lv.t < 0.5 ? lv.fine : lv.coarse);
  }
});

test('the cross-fade is continuous: no step pops in or out as the zoom sweeps', () => {
  const weights = (wpp) => {
    const lv = G.gridLevels(wpp);
    const m = new Map([[lv.fine, 1 - lv.t]]);
    m.set(lv.coarse, (m.get(lv.coarse) ?? 0) + lv.t);
    return m;
  };
  let prev = weights(SWEEP[0]);
  for (const wpp of SWEEP.slice(1)) {
    const cur = weights(wpp);
    for (const s of new Set([...prev.keys(), ...cur.keys()]))
      assert.ok(Math.abs((cur.get(s) ?? 0) - (prev.get(s) ?? 0)) < 0.06, `step ${s} at ${wpp}`);
    prev = cur;
  }
});

test('fade ends: a ×2.5 pair fades over 48 → 40 px, a ×2 pair over 60 → 40 px', () => {
  assert.deepEqual(G.gridLevels(20 / 40), { fine: 20, coarse: 50, t: 1, level: 50 });
  assert.ok(G.gridLevels(20 / 48).t < 1e-12, 'the ×2.5 fade starts at 48 px');
  assert.deepEqual(G.gridLevels(20 / 50), { fine: 20, coarse: 50, t: 0, level: 20 });
  assert.ok(G.gridLevels(10 / 60).t < 1e-12, 'the ×2 fade starts at 60 px');
  assert.deepEqual(G.gridLevels(10 / 65), { fine: 10, coarse: 20, t: 0, level: 10 });
  const mid = G.gridLevels(10 / 49);
  assert.ok(mid.t > 0.4 && mid.t < 0.6 && mid.fine === 10, `t ${mid.t} mid-fade`);
});

test('degenerate zooms: no grid for a non-finite scale, clamped ends beyond the ladder', () => {
  for (const wpp of [NaN, 0, -1, Infinity]) assert.equal(G.gridLevels(wpp), null);
  assert.deepEqual(G.gridLevels(1e-6), { fine: 1, coarse: 2, t: 0, level: 1 });
  assert.deepEqual(G.gridLevels(1e9), { fine: 1e5, coarse: 1e5, t: 0, level: 1e5 });
});

test('lines: whole multiples of the step spanning the canvas, a major every fifth', () => {
  const view = buildView(CANVAS);
  const { v, h } = G.gridLines(view, 50, { w: CANVAS.width, h: CANVAS.height });
  for (const [lines, size] of [
    [v, CANVAS.width],
    [h, CANVAS.height],
  ]) {
    assert.ok(lines.length > 5);
    lines.forEach((l, i) => {
      assert.ok(l.pm % 50 === 0, `${l.pm} is a whole step`);
      assert.equal(l.major, (l.pm / 50) % 5 === 0, `${l.pm} major`);
      if (i) assert.equal(l.pm - lines[i - 1].pm, 50);
      assert.ok(l.at >= -EPS && l.at <= size + EPS, `${l.at} on the canvas`);
    });
    const k = (lines[1].at - lines[0].at) / 50; // the next line either side is off the canvas
    assert.ok(lines[0].at - 50 * k < 0 && lines.at(-1).at + 50 * k > size);
  }
});

test('a grid line sits at the same world pm under any pan or zoom, moving with view.project', () => {
  const at = (cam, mode = 'ortho') => {
    Object.assign(SimState.view, { mode, ...cam });
    const view = buildView(CANVAS);
    const z = G.gridDepth(view);
    const { v, h } = G.gridLines(view, 100, { w: CANVAS.width, h: CANVAS.height, z });
    for (const l of v) assert.equal(l.at, view.project(l.pm, 0, z)[0]);
    for (const l of h) assert.equal(l.at, view.project(0, l.pm, z)[1]);
    return { view, x: new Map(v.map((l) => [l.pm, l.at])), y: new Map(h.map((l) => [l.pm, l.at])) };
  };
  for (const mode of ['ortho', 'persp']) {
    const a = at({ zoom: 1, panX: 0, panY: 0 }, mode);
    const b = at({ zoom: 1, panX: 130, panY: -45 }, mode);
    const k = a.view.scale * (mode === 'persp' ? a.view.project(0, 0, G.gridDepth(a.view))[2] : 1);
    for (const [pm, sx] of a.x)
      if (b.x.has(pm)) assert.ok(Math.abs(b.x.get(pm) - sx + 130 * k) < 1e-6);
    for (const [pm, sy] of a.y)
      if (b.y.has(pm)) assert.ok(Math.abs(b.y.get(pm) - sy - 45 * k) < 1e-6);
    const c = at({ zoom: 2.5, panX: 0, panY: 0 }, mode); // zoom about the canvas centre
    const cx = a.view.xf.cx;
    for (const [pm, sx] of c.x)
      if (a.x.has(pm)) assert.ok(Math.abs(sx - cx - 2.5 * (a.x.get(pm) - cx)) < 1e-6, `${pm}`);
  }
});

test('3D: the grid plane is the Focal_Slab depth and its spacing follows the perspective there', () => {
  Object.assign(SimState.view, { mode: 'persp', zoom: 1.4, slabDepth: 300, slabThickness: 200 });
  const view = buildView(CANVAS);
  assert.equal(G.gridDepth(view), 300);
  const s = perspScale(300, view.focus[2], view.xf.camDist);
  assert.ok(Math.abs(G.worldPerPxAt(view, 300) * view.scale * s - 1) < 1e-9);
  const { v } = G.gridLines(view, 100, { w: CANVAS.width, h: CANVAS.height });
  assert.ok(Math.abs(v[1].at - v[0].at - 100 * view.scale * s) < 1e-9);
  SimState.view.mode = 'ortho'; // 2D: the focal plane, no perspective
  const flat = buildView(CANVAS);
  assert.equal(G.gridDepth(flat), 0);
  assert.ok(Math.abs(G.worldPerPxAt(flat, 0) * flat.scale - 1) < 1e-9);
});
