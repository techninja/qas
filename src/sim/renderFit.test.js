/**
 * The Zoom_Fit framing model (canvas-first-ui task 28.4): `fitScale` frames
 * the box plus the Ghost_Margin inside the Fit_Rect, centred, meeting it on
 * the limiting axis, in the 2D and the 3D view; `refitCamera`'s cases;
 * `fitRect` with docked panels and its 40 % fallback; and the projection
 * centre at the Fit_Rect centre, so a wide box on a portrait canvas, or
 * beside a docked panel, shows whole.
 * **Validates: Requirements 36.8, 36.10, 36.11, 36.13, 36.14**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import SimState from '#store/SimState.js';
import { buildView } from '#sim/renderView.js';
import { viewTransform, worldToScreen } from '#sim/renderTransform.js';
import * as F from '#sim/renderFit.js';

const M = F.GHOST_MARGIN_FRAC;
const num = (min, max) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

/** Bounding rect (px) of the eight projected corners of the box grown by `m` in x and y. */
function footprint(box, rect, persp, scale, m = M) {
  const [W, H, D] = box;
  const fitRect = rect;
  const xf = viewTransform({ width: 4000, height: 4000 }, { ppm: scale, box, focus: [W / 2, H / 2, 0], persp, fitRect }); // prettier-ignore
  const pts = [];
  for (const x of [-m * W, W + m * W])
    for (const y of [-m * H, H + m * H])
      for (const z of [-D / 2, D / 2]) pts.push(worldToScreen(xf, x, y, z));
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
}

test('fitScale: the box plus margin lies inside the Fit_Rect, centred, meeting it on the limiting axis', () => {
  const arb = fc.record({
    box: fc.tuple(num(50, 20000), num(50, 20000), fc.oneof(fc.constant(0), num(1, 20000))),
    rect: fc.record({ x: num(0, 1500), y: num(0, 1500), w: num(80, 2400), h: num(80, 2400) }),
    persp: fc.boolean(),
  });
  fc.assert(
    fc.property(arb, ({ box, rect, persp }) => {
      const s = F.fitScale(box, M, rect, persp);
      assert.ok(s > 0 && Number.isFinite(s));
      const f = footprint(box, rect, persp, s);
      const gaps = [f.l - rect.x, rect.x + rect.w - f.r, f.t - rect.y, rect.y + rect.h - f.b];
      const tol = 1e-6 * Math.max(rect.w, rect.h);
      for (const g of gaps) assert.ok(g >= -tol, `inside: ${gaps}`);
      assert.ok(
        Math.abs(gaps[0] - gaps[1]) <= tol && Math.abs(gaps[2] - gaps[3]) <= tol,
        'centred',
      );
      assert.ok(Math.min(gaps[0], gaps[2]) <= 0.5, `meets the limiting axis: ${gaps}`);
    }),
    { numRuns: 300 },
  );
});

test('fitScale: the 3D footprint is the near face; degenerate inputs give null, never 0 or Infinity', () => {
  const box = [2400, 2400, 2400];
  const rect = { x: 0, y: 0, w: 1000, h: 800 };
  const flat = F.fitScale(box, M, rect, false);
  assert.equal(flat, 800 / 2400 / 1.24);
  assert.equal(F.footprintScale(box, true), 1.6 / 1.1); // camDist = 1.6 × 2400, near face at +D/2
  assert.ok(Math.abs(F.fitScale(box, M, rect, true) - flat / (1.6 / 1.1)) < 1e-15);
  assert.equal(F.footprintScale(box, false), 1);
  assert.equal(F.footprintScale([2000, 1200, 0], true), 1);
  for (const [b, r] of [
    [[0, 1200, 0], rect],
    [[2000, -5, 0], rect],
    [[NaN, 1200, 0], rect],
    [[2000, Infinity, 0], rect],
    [[2000, 1200, 0], { x: 0, y: 0, w: 0, h: 600 }],
    [[2000, 1200, 0], null],
    [[1e-320, 1e-320, 0], rect], // both axes overflow to Infinity
  ])
    assert.equal(F.fitScale(b, M, /** @type {any} */ (r), false), null, JSON.stringify(b));
});

test('refitCamera: a fitted view re-fits, a zoomed-in one keeps its drawn scale and pan, an unchanged scale changes nothing', () => {
  const fitted = { zoom: 1, panX: 0, panY: 0 };
  // At or beyond the old fit: the fitted camera at the new fit.
  assert.deepEqual(F.refitCamera({ zoom: 1, panX: 30, panY: -9 }, 0.5, 0.4), fitted);
  assert.deepEqual(F.refitCamera({ zoom: 0.8, panX: 3, panY: 2 }, 0.5, 0.7), fitted);
  // Closer in: zoom · old / new keeps the drawn scale (2 × 0.5 = 2.5 × 0.4 px/pm), the pan in pm kept.
  const cam = { zoom: 2, panX: 120, panY: -40 };
  assert.deepEqual(F.refitCamera(cam, 0.5, 0.4), { zoom: 2.5, panX: 120, panY: -40 });
  // ... unless that drawn scale is at or beyond the new fit.
  assert.deepEqual(F.refitCamera(cam, 0.5, 1), fitted);
  assert.deepEqual(F.refitCamera(cam, 0.5, 1.25), fitted);
  // An unchanged scale returns the camera itself, whatever its zoom.
  for (const c of [cam, { zoom: 0.7, panX: 5, panY: 5 }])
    assert.equal(F.refitCamera(c, 0.4, 0.4), c);
});

test('fitRect: docked columns are cut off the canvas; none, or under 40 % left, is the whole canvas', () => {
  const c = { width: 1024, height: 768 };
  const whole = { x: 0, y: 0, w: 1024, h: 768 };
  assert.deepEqual(F.fitRect(c), whole);
  assert.deepEqual(F.fitRect(c, []), whole);
  const right = { x: 640, y: 60, w: 384, h: 700 };
  assert.deepEqual(F.fitRect(c, [right]), { x: 0, y: 0, w: 640, h: 768 });
  const left = { x: 0, y: 60, w: 300, h: 340 };
  const left2 = { x: 0, y: 400, w: 320, h: 360 }; // a column of two: the wider one counts
  assert.deepEqual(F.fitRect(c, [left, left2]), { x: 320, y: 0, w: 704, h: 768 });
  // Both columns leave 320 px of 1024 (31 %), under FIT_MIN_FRAC: the whole canvas again.
  assert.deepEqual(F.fitRect(c, [left2, right]), whole);
  const p = { width: 768, height: 1024 };
  assert.deepEqual(F.fitRect(p, [{ x: 0, y: 0, w: 384, h: 1024 }]), {
    x: 384,
    y: 0,
    w: 384,
    h: 1024,
  }); // 50 %
  assert.deepEqual(F.fitRect(p, [{ x: 0, y: 0, w: 384, h: 900 }, { x: 384, y: 0, w: 384, h: 900 }]), { x: 0, y: 0, w: 768, h: 1024 }); // prettier-ignore
  assert.deepEqual(
    F.fitRect(c, [
      { x: 0, y: 0, w: 0, h: 9 },
      { x: NaN, y: 0, w: 5, h: 5 },
    ]),
    whole,
  );
  assert.equal(F.FIT_MIN_FRAC, 0.4);
});

/** The drawn box corners (px) of the current scene through `buildView`, 2D. */
function drawnBox(canvas) {
  const v = buildView(canvas);
  const [W, H] = v.box;
  const pts = [v.project(0, 0), v.project(W, H)];
  return { l: pts[0][0], t: pts[0][1], r: pts[1][0], b: pts[1][1], v };
}

test('a wide box on a portrait canvas shows whole, centred, with the margin on every side', () => {
  const canvas = { width: 768, height: 1024 };
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 400, atoms: [] });
  SimState.view = { mode: 'ortho', locality: 1, zoom: 1, panX: 0, panY: 0 };
  SimState.fitRect = F.fitRect(canvas);
  SimState.pxPerPm = F.fitScale([2000, 1200, 400], M, SimState.fitRect, false);
  const d = drawnBox(canvas);
  const margin = M * 2000 * SimState.pxPerPm; // ≈ 74 px: the width limits
  assert.ok(
    Math.abs(d.l - margin) < 1e-6 && Math.abs(canvas.width - d.r - margin) < 1e-6,
    `${d.l} ${d.r}`,
  );
  assert.ok(
    d.t > margin && Math.abs(d.t - (canvas.height - d.b)) < 1e-6,
    'the larger gap above and below',
  );
  assert.ok(d.r - d.l < canvas.width && d.b - d.t < canvas.height);
  SimState.fitRect = null;
});

test('the projection centre is the Fit_Rect centre: pan 0 centres the box beside a docked panel', () => {
  const canvas = { width: 1024, height: 768 };
  Object.assign(SimState, { domainW: 2000, domainH: 1200, domainDepth: 400, atoms: [{ id: 1, x: 500, y: 300, z: 0 }] }); // prettier-ignore
  SimState.view = { mode: 'ortho', locality: 1, zoom: 1, panX: 0, panY: 0 };
  SimState.fitRect = F.fitRect(canvas, [{ x: 640, y: 50, w: 384, h: 718 }]);
  SimState.pxPerPm = F.fitScale([2000, 1200, 400], M, SimState.fitRect, false);
  const d = drawnBox(canvas);
  assert.ok(Math.abs((d.l + d.r) / 2 - 320) < 1e-9 && Math.abs((d.t + d.b) / 2 - 384) < 1e-9);
  assert.ok(d.l > 0 && d.r < 640, 'clear of the docked column');
  const a = d.v.atoms[0]; // the "screen pm" frame agrees with the projection
  assert.ok(Math.abs(a.x * d.v.scale + d.v.offX - a._sx) < 1e-9);
  assert.ok(Math.abs(a.y * d.v.scale + d.v.offY - a._sy) < 1e-9);
  assert.deepEqual([d.v.xf.cx, d.v.xf.cy, d.v.xf.w, d.v.xf.h], [320, 384, 1024, 768]);
  SimState.fitRect = null;
  assert.deepEqual(
    [buildView(canvas).xf.cx, buildView(canvas).xf.cy],
    [512, 384],
    'none: the canvas centre',
  );
});
