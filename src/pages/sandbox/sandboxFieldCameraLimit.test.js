/**
 * The Camera's soft limits (canvas-first-ui task 28.4): the zoom-out and
 * pan rubber-bands resist past their bounds by less than the free motion,
 * invert exactly, and settle to the bounds; the soft pan limit keeps the
 * Fit_Rect inside a wider footprint, centres a narrower one, and keeps part
 * of the box itself in view at ZOOM_MAX.
 * **Validates: Requirements 36.5, 36.6, 36.15**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '#pages/sandbox/sandboxFieldCameraLimit.js';
import { ZOOM_MAX, ZOOM_MIN } from '#pages/sandbox/sandboxFieldCameraMath.js';
import { GHOST_MARGIN_FRAC as M, fitScale } from '#sim/renderFit.js';
import { viewTransform, worldToScreen } from '#sim/renderTransform.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`); // prettier-ignore

test('the zoom rubber-band resists below the Zoom_Fit and settles to it', () => {
  let prev = 0;
  for (const z of [ZOOM_MIN, 0.3, 0.5, 0.8, 0.95, 0.999]) {
    const r = L.resistZoom(z);
    assert.ok(r > z && r < 1, `${z} shows as ${r}: past the fit by less than the free zoom`);
    assert.ok(r > Math.exp(-L.ZOOM_SPAN) && r > prev, 'above half the fit, and monotone');
    close(L.unresistZoom(r), z, 1e-12);
    assert.equal(L.settleZoom(r), 1, 'a release springs back to the Zoom_Fit');
    prev = r;
  }
  const e = 1e-6; // the first motion past the bound is damped to RESIST_C
  close((1 - L.resistZoom(Math.exp(-e))) / e, L.RESIST_C, 1e-3);
  for (const z of [1, 1.5, ZOOM_MAX]) {
    assert.equal(L.resistZoom(z), z, 'no resistance at or inside the fit');
    assert.equal(L.unresistZoom(z), z);
    assert.equal(L.settleZoom(z), z, 'a settled zoom is unchanged');
  }
  assert.equal(L.settleZoom(NaN), 1);
  assert.equal(L.settleZoom(99), ZOOM_MAX);
  assert.equal(L.unresistZoom(0.5), ZOOM_MIN, 'the hard floor under the rubber-band');
});

test('the pan rubber-band resists past the soft limit and settles exactly to it', () => {
  const b = { x: { lo: -100, hi: 100, span: 200 }, y: { lo: 0, hi: 0, span: 150 } };
  const free = { zoom: 2, panX: 300, panY: -80 };
  const shown = L.resistPan(free, b);
  assert.ok(shown.panX > 100 && shown.panX < 300 && shown.panX < 100 + 200, `x ${shown.panX}`);
  assert.ok(shown.panY < 0 && shown.panY > -80 && shown.panY > -150, `y ${shown.panY}`);
  const back = L.unresistPan(shown, b);
  close(back.panX, 300);
  close(back.panY, -80);
  assert.deepEqual(L.settlePan(shown, b), { zoom: 2, panX: 100, panY: 0 });
  const inside = { zoom: 2, panX: 40, panY: 0 };
  assert.deepEqual(L.resistPan(inside, b), inside);
  assert.deepEqual(L.settlePan(inside, b), inside, 'settling a settled view changes nothing');
  assert.equal(L.band(1e9, 50) < 50, true, 'never a hard wall, never past the span');
});

test('panBounds: the Fit_Rect stays inside a wider footprint and a narrower axis centres the box', () => {
  // 2D: a 2000 × 1200 pm box at 0.5 px/pm is 1240 × 744 px with the margin; the rect is 1000 × 600.
  const b = L.panBounds([2000, 1200, 0], M, { w: 1000, h: 600 }, 0.5, false);
  close(b.x.hi, 240);
  close(b.x.lo, -240);
  close(b.y.hi, 144);
  close(b.x.span, (0.25 * 1000) / 0.5);
  // At the Zoom_Fit of a wide box on a portrait rect the footprint is no wider on either axis: pan 0.
  const rect = { x: 0, y: 0, w: 768, h: 1024 };
  const fit = L.panBounds(
    [2000, 1200, 0],
    M,
    rect,
    fitScale([2000, 1200, 0], M, rect, false),
    false,
  );
  for (const v of [fit.x.lo, fit.x.hi, fit.y.lo, fit.y.hi]) close(v, 0, 1e-9);
  // A locality focus: the bounds move so the box itself stays put.
  const off = L.panBounds([2000, 1200, 0], M, { w: 1000, h: 600 }, 0.5, false, [1500, 600, 0]);
  close(off.x.lo, -500 - 240);
  close(off.x.hi, -500 + 240);
});

/** Whether the box itself (no margin, the near face in 3D) overlaps `rect` at camera `cam`. */
function boxInRect(box, rect, persp, ppm, cam) {
  const [W, H, D] = box;
  const xf = viewTransform({ width: rect.x + rect.w, height: rect.y + rect.h }, { ppm, box, focus: [W / 2, H / 2, 0], persp, fitRect: rect }, cam); // prettier-ignore
  const [l, t] = worldToScreen(xf, 0, 0, D / 2);
  const [r, b] = worldToScreen(xf, W, H, D / 2);
  return l < rect.x + rect.w && r > rect.x && t < rect.y + rect.h && b > rect.y;
}

test('at ZOOM_MAX the settled pan at either bound keeps part of the box in the Fit_Rect, 2D and 3D', () => {
  for (const [box, rect] of [
    [[2000, 1200, 400], { x: 0, y: 0, w: 768, h: 1024 }],
    [[2400, 2400, 2400], { x: 384, y: 0, w: 640, h: 768 }],
    [[12000, 300, 0], { x: 0, y: 0, w: 1024, h: 768 }],
  ])
    for (const persp of [false, true]) {
      const ppm = fitScale(box, M, rect, persp);
      for (const zoom of [1, 2.5, ZOOM_MAX]) {
        const b = L.panBounds(box, M, rect, ppm * zoom, persp);
        for (const panX of [b.x.lo, b.x.hi])
          for (const panY of [b.y.lo, b.y.hi]) {
            const tag = JSON.stringify({ box, persp, zoom, panX, panY });
            assert.ok(boxInRect(box, rect, persp, ppm, { zoom, panX, panY }), tag);
          }
      }
    }
});
