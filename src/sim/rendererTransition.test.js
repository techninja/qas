/**
 * Unit examples for Transition_Pair opacity and drawing (Req 16.1).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { transitionOpacity, drawTransitions } from './rendererTransition.js';

test('transitionOpacity is the clamped linear map', () => {
  assert.equal(transitionOpacity(0.25, 0.25, 0.55), 0);
  assert.equal(transitionOpacity(0.55, 0.25, 0.55), 1);
  assert.ok(Math.abs(transitionOpacity(0.4, 0.25, 0.55) - 0.5) < 1e-12);
  assert.equal(transitionOpacity(0.0, 0.1, 0.4), 0);
  assert.equal(transitionOpacity(2.0, 0.1, 0.4), 1);
});

test('transitionOpacity handles NaN BO and off == on', () => {
  assert.equal(transitionOpacity(NaN, 0.25, 0.55), 0);
  assert.equal(transitionOpacity(Infinity, 0.25, 0.55), 1);
  assert.equal(transitionOpacity(0.3, 0.3, 0.3), 1);
  assert.equal(transitionOpacity(0.29, 0.3, 0.3), 0);
});

// Feature: physics-platform-buildout, Property 31: Transition opacity is the clamped linear map
// **Validates: Requirements 16.1**
describe('Property 31: transition opacity is the clamped linear map', () => {
  const RUNS = { numRuns: 200 };
  const val = fc.double({ min: -10, max: 10, noNaN: true, noDefaultInfinity: true });
  const span = fc.double({ min: 1e-3, max: 10, noNaN: true, noDefaultInfinity: true });
  const bo = fc.double({ min: -30, max: 30, noNaN: true, noDefaultInfinity: true });
  /** Independent reference: clamp((bo − off)/(on − off), 0, 1). */
  const ref = (b, off, on) => Math.min(1, Math.max(0, (b - off) / (on - off)));

  test('equals the clamp reference, lies in [0,1], saturates outside [off,on]', () => {
    fc.assert(
      fc.property(bo, val, span, (b, off, s) => {
        const on = off + s;
        const y = transitionOpacity(b, off, on);
        assert.ok(Math.abs(y - ref(b, off, on)) <= 1e-12);
        assert.ok(y >= 0 && y <= 1);
        if (b <= off) assert.equal(y, 0);
        if (b >= on) assert.equal(y, 1);
      }),
      RUNS,
    );
  });

  test('is monotone non-decreasing in bo', () => {
    fc.assert(
      fc.property(bo, bo, val, span, (b1, b2, off, s) => {
        const on = off + s;
        const [lo, hi] = b1 <= b2 ? [b1, b2] : [b2, b1];
        assert.ok(transitionOpacity(lo, off, on) <= transitionOpacity(hi, off, on));
      }),
      RUNS,
    );
  });

  test('is linear between off and on', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), val, span, (t, off, s) => {
        const on = off + s;
        const b = off + t * (on - off);
        assert.ok(Math.abs(transitionOpacity(b, off, on) - t) <= 1e-9);
      }),
      RUNS,
    );
  });

  test('degenerate on ≤ off is a step at on', () => {
    fc.assert(
      fc.property(bo, val, fc.double({ min: 0, max: 10, noNaN: true }), (b, on, d) => {
        const off = on + d;
        assert.equal(transitionOpacity(b, off, on), b >= on ? 1 : 0);
        assert.equal(transitionOpacity(on, off, on), 1);
      }),
      RUNS,
    );
  });

  test('NaN bo gives 0; ±Infinity bo clamps', () => {
    fc.assert(
      fc.property(val, fc.double({ min: -10, max: 10, noNaN: true }), (off, on) => {
        assert.equal(transitionOpacity(NaN, off, on), 0);
        assert.equal(transitionOpacity(Infinity, off, on), 1);
        assert.equal(transitionOpacity(-Infinity, off, on), 0);
      }),
      RUNS,
    );
  });
});

test('drawTransitions strokes one dashed line per visible pair', () => {
  const calls = [];
  const ctx = {
    save() {},
    restore() {},
    setLineDash(d) {
      calls.push(['dash', d.length]);
    },
    set strokeStyle(s) {
      calls.push(['style', s]);
    },
  };
  const atoms = { 0: { x: 0, y: 0 }, 1: { x: 1, y: 0 }, 2: { x: 2, y: 0 } };
  // Pair (0,1) at BO = 0.40 → 0.5; pair (1,2) at OFF → invisible; pair (0,9) has no atom.
  const view = new Float64Array([0, 1, 0.4, 1, 2, 0.25, 0, 9, 0.5]);
  const segs = [];
  const n = drawTransitions(
    ctx,
    { view, count: 3, off: 0.25, on: 0.55 },
    (s) => atoms[s],
    (a, b) => segs.push([a, b]),
  );
  assert.equal(n, 1);
  assert.deepEqual(segs, [[atoms[0], atoms[1]]]);
  assert.ok(calls.some(([k, v]) => k === 'dash' && v > 0));
  assert.ok(calls.some(([k, v]) => k === 'style' && v.endsWith(',0.500)')));
  assert.equal(
    drawTransitions(
      ctx,
      null,
      () => undefined,
      () => {},
    ),
    0,
  );
});
