/**
 * Focal-depth gesture math (canvas-first-ui task 14.2): wheel routing with
 * and without a modifier, the depth moved by a wheel step, a drag, and a
 * key, clamping to the box, two-finger translation vs pinch, the thickness
 * steps, and the gauge's track mapping.
 * **Validates: Requirements 9.3, 20.4**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fd from '#sim/focalDepth.js';
import { SLAB_MIN_PM, focalSlab } from '#sim/renderSlab.js';

const D = 2000;
const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-9, `${a} ≉ ${b}`);

test('wheel routing: Shift or Alt moves the depth in 3D only; plain, Ctrl and Meta wheels zoom', () => {
  const route = (mods, on = true) => fd.wheelRoute({ deltaY: 100, ...mods }, on);
  assert.equal(route({}), 'zoom');
  assert.equal(route({ shiftKey: true }), 'depth');
  assert.equal(route({ altKey: true }), 'depth');
  assert.equal(route({ shiftKey: true, ctrlKey: true }), 'zoom', 'Ctrl+wheel is a trackpad pinch');
  assert.equal(route({ altKey: true, metaKey: true }), 'zoom');
  assert.equal(route({ shiftKey: true }, false), 'zoom', 'the 2D view keeps every wheel a zoom');
  assert.equal(route({ altKey: true }, false), 'zoom');
});

test('a wheel scroll down goes deeper; the span crosses the box; Shift-swapped deltaX and lines count', () => {
  close(fd.depthByWheel(0, { deltaY: 100 }, D), (-100 * D) / fd.DEPTH_WHEEL_SPAN_PX);
  close(fd.depthByWheel(0, { deltaY: -100 }, D), (100 * D) / fd.DEPTH_WHEEL_SPAN_PX);
  close(fd.depthByWheel(0, { deltaY: 0, deltaX: 100 }, D), fd.depthByWheel(0, { deltaY: 100 }, D));
  close(fd.depthByWheel(0, { deltaY: 3, deltaMode: 1 }, D), fd.depthByWheel(0, { deltaY: 48 }, D));
  let z = D / 2;
  for (let i = 0; i < fd.DEPTH_WHEEL_SPAN_PX / 100; i++) z = fd.depthByWheel(z, { deltaY: 100 }, D);
  close(z, -D / 2); // front face to back face in DEPTH_WHEEL_SPAN_PX of scroll
  assert.equal(fd.depthByWheel(-990, { deltaY: 500 }, D), -D / 2, 'clamped at the back face');
  assert.equal(fd.depthByWheel(990, { deltaY: -500 }, D), D / 2, 'clamped at the front face');
  assert.equal(fd.depthByWheel(120, { deltaY: NaN }, D), 120);
  assert.equal(fd.depthByWheel(NaN, { deltaY: 0 }, D), 0, 'no depth yet: the midplane');
});

test('a drag down goes deeper, one span crosses the box, and the result is clamped', () => {
  close(fd.depthByDrag(0, 100, D, 500), -400);
  close(fd.depthByDrag(0, -100, D, 500), 400);
  close(fd.depthByDrag(D / 2, 500, D, 500), -D / 2);
  assert.equal(fd.depthByDrag(0, 10_000, D, 500), -D / 2);
  assert.equal(fd.depthByDrag(0, -10_000, D, 500), D / 2);
  assert.equal(fd.depthByDrag(300, 50, D, 0), 300, 'no span: no move');
  assert.equal(fd.depthByDrag(300, NaN, D, 500), 300);
  assert.equal(fd.depthByDrag(300, 50, 0, 500), 0, 'a flat box has only the midplane');
});

test('gauge keys step the depth and stop at the faces; other keys are not used', () => {
  close(fd.depthByKey(0, 'ArrowUp', D), fd.KEY_STEP * D);
  close(fd.depthByKey(0, 'ArrowDown', D), -fd.KEY_STEP * D);
  close(fd.depthByKey(0, 'PageDown', D), -fd.PAGE_STEP * D);
  assert.equal(fd.depthByKey(0, 'Home', D), D / 2);
  assert.equal(fd.depthByKey(0, 'End', D), -D / 2);
  assert.equal(fd.depthByKey(D / 2, 'PageUp', D), D / 2);
  for (const k of ['a', 'Enter', 'ArrowLeft', ' ']) assert.equal(fd.depthByKey(0, k, D), null);
});

const pt = (x, y) => ({ x, y });
/** Classify fingers starting at a0, b0 and each moved by its own delta. */
const kind = (a0, b0, da, db) =>
  fd.twoFingerKind(a0, b0, pt(a0.x + da[0], a0.y + da[1]), pt(b0.x + db[0], b0.y + db[1]));

test('two fingers: undecided below the threshold, a parallel vertical drag is depth, else a pinch', () => {
  const [a, b] = [pt(300, 400), pt(420, 380)];
  const T = fd.TWO_FINGER_DECIDE_PX;
  assert.equal(kind(a, b, [0, T - 1], [0, T - 1]), null, 'not decided yet');
  assert.equal(kind(a, b, [NaN, 0], [0, 0]), null);
  for (const dy of [T, 40, -T, -120]) {
    assert.equal(kind(a, b, [0, dy], [0, dy]), 'depth', `parallel drag ${dy}`);
    assert.equal(kind(a, b, [2, dy], [-3, dy * 0.9]), 'depth', `near-parallel drag ${dy}`);
  }
  // Translation vs spread: spreading or closing the fingers is a pinch.
  assert.equal(kind(a, b, [-30, 0], [30, 0]), 'pinch', 'spread apart');
  assert.equal(kind(pt(300, 300), pt(300, 500), [0, -30], [0, 30]), 'pinch', 'vertical spread');
  assert.equal(kind(pt(300, 300), pt(300, 500), [0, 40], [0, 10]), 'pinch', 'spread > ¾ the move');
  assert.equal(kind(a, b, [0, 40], [0, 10]), 'depth', 'side by side, uneven: still a drag');
  // One pointermove per finger: a lead finger waits for the other, then a resting finger pinches.
  assert.equal(kind(a, b, [0, 2 * T], [0, 0]), null, 'the second finger has not reported yet');
  assert.equal(kind(a, b, [0, 2 * T], [0, T]), 'depth');
  assert.equal(kind(a, b, [0, fd.LAG_WAIT * T], [0, 0]), 'pinch', 'one finger still');
  assert.equal(kind(a, b, [40, 0], [40, 0]), 'pinch', 'a horizontal two-finger pan');
  assert.equal(kind(a, b, [30, 40], [30, 40]), 'pinch', 'a diagonal pan');
  assert.equal(kind(a, b, [0, 30], [0, -30]), 'pinch', 'opposite vertical moves');
});

test('thickness steps by THICKNESS_STEP within [SLAB_MIN_PM, D]', () => {
  close(fd.stepThickness(400, 1, D), 400 * fd.THICKNESS_STEP);
  close(fd.stepThickness(400, -1, D), 400 / fd.THICKNESS_STEP);
  assert.equal(fd.stepThickness(1900, 1, D), D);
  assert.equal(fd.stepThickness(55, -1, D), SLAB_MIN_PM);
  assert.equal(fd.stepThickness(400, 0, D), 400);
});

test('the gauge band spans the slab within the box; a press maps back to the depth it shows', () => {
  const slab = focalSlab({ mode: 'persp', slabDepth: 500, slabThickness: 400 }, D);
  const b = fd.gaugeBand(slab, D);
  close(b.top, 0.5 - 700 / D);
  close(b.height, 400 / D);
  close(b.focus, 0.5 - 500 / D);
  close(fd.depthAtGauge(b.focus, D), 500);
  assert.deepEqual(
    fd.gaugeBand(focalSlab({ mode: 'persp', slabDepth: 0, slabThickness: 9e9 }, D), D),
    {
      ...{ top: 0, height: 1, focus: 0.5 },
    },
  );
  const edge = fd.gaugeBand(focalSlab({ mode: 'persp', slabDepth: D / 2 }, D), D);
  assert.deepEqual([edge.top, edge.focus], [0, 0], 'a band at the front face is cut at the top');
  assert.equal(fd.depthAtGauge(-0.2, D), D / 2);
  assert.equal(fd.depthAtGauge(1.4, D), -D / 2);
});
