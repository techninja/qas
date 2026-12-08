/**
 * Frame passes of task 28.2 (canvas-first-ui; design §28): `drawAdaptiveGrid`
 * strokes the world-anchored Grid_Level lines through the built view's
 * `project` (at the Focal_Slab depth in 3D), majors stronger than minors and
 * the cross-fade partner at its weight; `drawScaleBar` draws the corner ruler
 * with its label; `drawBoxBoundary` (task 28.3) draws the clear box outline
 * in 2D and the 12 edges in 3D, dimmer toward the far face; none of them
 * sends a Command. The bridge is a real simClient over a recording port.
 * **Validates: Requirements 35.1, 35.3, 35.4, 35.6, 35.7, 36.1**
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { createSimClient } from '#sim/simClient.js';
import { bridge } from '#sim/wasmBridgeState.js';
import { buildView } from '#sim/renderView.js';
import { gridDepth, gridLevels, worldPerPxAt } from '#sim/renderGrid.js';
import { drawScaleBar, scaleBarLabel, scaleBarSpan } from '#sim/renderScaleBar.js';
import { BOX_STYLE, GRID_STYLE, drawAdaptiveGrid, drawBoxBoundary } from '#sim/rendererFrame.js';

const [W, H] = [1100, 700];
const CANVAS = { width: W, height: H };

/** A 2D context that records every call and property set. */
function recorder() {
  const ops = [];
  const ctx = new Proxy(/** @type {Record<string | symbol, any>} */ ({}), {
    get: (t, k) =>
      k === 'measureText'
        ? (s) => ({ width: 6.6 * String(s).length })
        : k in t
          ? t[k]
          : (...a) => ops.push([k, ...a]),
    set: (t, k, v) => ((t[k] = v), ops.push(['set', k, v]), true),
  });
  return { ctx: /** @type {any} */ (ctx), ops };
}

/** The grid strokes: per stroke, its alpha and the x of each vertical line (x, 0) → (x, H). */
function verticalStrokes(ops) {
  const out = [];
  let cur = null,
    move = null;
  for (const [k, ...a] of ops) {
    if (k === 'set' && a[0] === 'strokeStyle')
      cur = { alpha: +/,([\d.]+)\)$/.exec(a[1])[1], xs: [] };
    if (k === 'moveTo') move = a;
    if (k === 'lineTo' && move[1] === 0 && a[0] === move[0] && a[1] === H) cur.xs.push(a[0]);
    if (k === 'stroke') out.push(cur);
  }
  return out;
}

let posted;
beforeEach(() => {
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 900, pxPerPm: 0.42 });
  SimState.atoms = [{ id: 1, symbol: 'O', x: 1000, y: 600, z: 0 }];
  SimState.view = { mode: 'ortho', locality: 1 };
  posted = [];
  const port = { post: ({ seq, ...m }) => posted.push(m), on: () => {} };
  bridge.client = createSimClient(port, { shared: false });
  bridge.ready = true;
  posted.length = 0; // count only what the passes send
});
afterEach(() => Object.assign(bridge, { client: null, ready: false }));

for (const [mode, extra] of [
  ['ortho', {}],
  ['persp', { slabDepth: 250, slabThickness: 300 }],
]) {
  test(`${mode}: the grid strokes world lines through view.project, the bar its world length, no Command`, () => {
    for (const cam of [
      { zoom: 1, panX: 0, panY: 0 },
      { zoom: 2.2, panX: 140, panY: -60 },
      { zoom: 0.7, panX: -300, panY: 90 },
    ]) {
      Object.assign(SimState.view, { mode, ...extra, ...cam });
      const view = buildView(CANVAS);
      const z = gridDepth(view);
      assert.equal(z, mode === 'persp' ? 250 : 0, 'the grid plane');
      const { ctx, ops } = recorder();
      const lv = drawAdaptiveGrid(ctx, view, W, H);
      assert.deepEqual(lv, gridLevels(worldPerPxAt(view, z)));
      const strokes = verticalStrokes(ops);
      const fine = strokes.slice(0, 2); // minors then majors of the fine level
      assert.ok(fine[0].alpha < fine[1].alpha, 'major lines a little stronger');
      assert.ok(Math.abs(fine[1].alpha - GRID_STYLE.major * (1 - lv.t)) < 1e-4);
      for (const x of fine.flatMap((s) => s.xs)) {
        const pm = Math.round(
          (x - view.project(0, 0, z)[0]) / (view.project(1, 0, z)[0] - view.project(0, 0, z)[0]),
        );
        assert.ok(pm % lv.fine === 0, `${x} px is a whole ${lv.fine} pm line`);
        assert.equal(x, view.project(pm, 0, z)[0], 'placed by view.project');
      }
      assert.equal(strokes.length, lv.t > 0 ? 4 : 2, 'the fade partner only while it has weight');
      const bar = drawScaleBar(ctx, view, W, H);
      const span = scaleBarSpan(worldPerPxAt(view, z));
      assert.equal(bar.label, scaleBarLabel(span.pm));
      assert.ok(ops.some(([k, s]) => k === 'fillText' && s === bar.label));
      drawBoxBoundary(ctx, view);
    }
    assert.deepEqual(posted, [], 'the grid, the scale bar and the boundary send no Command');
  });
}

/** Each stroke of a boundary pass: its ink alpha, width, dash and the polylines it traced. */
function boundaryStrokes(ops) {
  const out = [];
  let cur = { lines: [] };
  for (const [k, ...a] of ops) {
    if (k === 'set' && a[0] === 'strokeStyle') cur.alpha = +/,([\d.]+)\)$/.exec(a[1])[1];
    if (k === 'set' && a[0] === 'lineWidth') cur.width = a[1];
    if (k === 'setLineDash') cur.dash = a[0];
    if (k === 'moveTo') cur.lines.push([[a[0], a[1]]]);
    if (k === 'lineTo') cur.lines.at(-1).push([a[0], a[1]]);
    if (k === 'stroke') (out.push(cur), (cur = { ...cur, lines: [] }));
  }
  return out;
}
const face = (view, z) =>
  [[0, 0], [2000, 0], [2000, 1200], [0, 1200]].map(([x, y]) => view.project(x, y, z).slice(0, 2)); // prettier-ignore
const loop = (p) => [...p, p[0]];

/** The strokes of the 'back' part (under the atoms) and the 'front' part (over them). */
function parts(view) {
  const [b, f] = [recorder(), recorder()];
  const drawn = drawBoxBoundary(b.ctx, view, 'back');
  assert.deepEqual(drawBoxBoundary(f.ctx, view, 'front'), drawn, 'one shape for both parts');
  return { drawn, back: boundaryStrokes(b.ops), front: boundaryStrokes(f.ops) };
}

test('the box boundary: the projected outline in 2D, the 12 edges dimming to the far face in 3D', () => {
  const flat = buildView(CANVAS);
  const { ctx, ops } = recorder();
  assert.equal(drawBoxBoundary(ctx, flat).kind, 'rect', 'no part: both');
  const [casing, line] = boundaryStrokes(ops);
  assert.deepEqual([casing.lines, line.lines], [[loop(face(flat, 0))], [loop(face(flat, 0))]]);
  assert.deepEqual(
    [casing.dash, line.dash],
    [[], BOX_STYLE.dash],
    'a dashed line on a solid casing',
  );
  assert.ok(line.alpha >= 0.5 && line.width >= 1.5, `clear: alpha ${line.alpha}, ${line.width} px`);
  const p2 = parts(flat);
  assert.deepEqual([p2.back, p2.front], [[], [casing, line]], 'in 2D all of it over the atoms');

  Object.assign(SimState.view, { mode: 'persp', slabDepth: 0, slabThickness: 300 });
  const deep = buildView(CANVAS);
  const [near, far] = [face(deep, 450), face(deep, -450)];
  const p3 = parts(deep);
  assert.deepEqual([p3.drawn.kind, p3.drawn.near, p3.drawn.far], ['box', near, far]);
  assert.equal(p3.back.length + p3.front.length, 4);
  const [[farS, sides], [nearCasing, nearS]] = [p3.back, p3.front];
  assert.deepEqual(farS.lines, [loop(far)], 'the far face');
  assert.deepEqual(
    sides.lines,
    far.map((p, i) => [p, near[i]]),
    'the four depth edges',
  );
  assert.deepEqual([nearCasing.lines, nearS.lines], [[loop(near)], [loop(near)]], 'the near face');
  assert.ok(nearS.alpha > sides.alpha && sides.alpha > farS.alpha, 'dimmer toward the back');
  assert.ok(near[2][0] - near[0][0] > far[2][0] - far[0][0], 'the near face draws larger');
  assert.equal(nearS.alpha, line.alpha, 'the near face in the 2D ink');

  SimState.view.locality = 0.4;
  const [b, f] = [recorder(), recorder()];
  assert.equal(drawBoxBoundary(b.ctx, buildView(CANVAS), 'back').kind, 'circle');
  drawBoxBoundary(f.ctx, buildView(CANVAS), 'front');
  assert.equal(
    b.ops.filter(([k]) => k === 'arc').length,
    1,
    'the locality circle, under the atoms',
  );
  assert.equal(f.ops.filter(([k]) => k === 'stroke').length, 0);
});
