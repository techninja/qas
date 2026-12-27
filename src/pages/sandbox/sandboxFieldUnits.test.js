/**
 * Time_Scale, Finger_Speed_Map and Speed_Cap clamp (canvas-first-ui task 8.4,
 * Req 11.2, 11.3), with a focused Property 7 check. Task 8.5 is the fuller
 * property test.
 */
// Feature: canvas-first-ui, Property 7: Gesture-injected velocity stays within the Speed_Cap
// **Validates: Requirements 11.2, 11.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import SimState from '#store/SimState.js';
import {
  SIM_FS_PER_S,
  SPEED_CAP_PM_FS,
  TIME_SCALE,
  clampVelocity,
  fingerSpeedToPmFs,
  launchSpeed,
} from '#pages/sandbox/sandboxFieldUnits.js';

const close = (a, b, tol = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
/** Uniform by value in [min, max] (fc.double is uniform over representable doubles). */
const U32 = 2 ** 32 - 1;
const val = (min, max) =>
  fc.integer({ min: 0, max: U32 }).map((i) => min + ((max - min) * i) / U32);
const cap = fc.oneof(fc.constant(SPEED_CAP_PM_FS), val(0, 1000));

test('Time_Scale: 1.5 fs per frame at 60 frames/s is 90 fs per wall second, ≈ 1.1e13× slower', () => {
  assert.equal(SIM_FS_PER_S, 90);
  close(TIME_SCALE, 1.111e13, 1e-3);
});

test('the default Speed_Cap is the SimState launch maximum, 62 pm/fs', () => {
  assert.equal(SPEED_CAP_PM_FS, 62);
  assert.equal(SimState.launchMaxSpeedPmFs, SPEED_CAP_PM_FS);
});

test('Finger_Speed_Map converts px/s through zoom and time scale, then clamps', () => {
  close(fingerSpeedToPmFs(900, 1), 10); // 900 pm per wall s = 900 pm per 90 fs
  close(fingerSpeedToPmFs(900, 2), 5); // zoomed in: the same swipe covers half the pm
  close(fingerSpeedToPmFs(90, 1, { timeScale: 0.5 }), 2); // slow motion: less sim time passes
  assert.equal(fingerSpeedToPmFs(1e6, 1), SPEED_CAP_PM_FS);
  assert.equal(fingerSpeedToPmFs(1e6, 1, { cap: 5 }), 5);
  assert.equal(fingerSpeedToPmFs(Infinity, 1), SPEED_CAP_PM_FS);
  assert.equal(fingerSpeedToPmFs(1e6, 1, { cap: NaN }), SPEED_CAP_PM_FS);
  for (const bad of [0, -5, NaN]) assert.equal(fingerSpeedToPmFs(bad, 1), 0);
  assert.equal(fingerSpeedToPmFs(900, 0), 0);
  assert.equal(fingerSpeedToPmFs(900, 1, { timeScale: 0 }), 0);
});

test('launchSpeed follows the aim log scale and stays in [0, cap]', () => {
  assert.equal(launchSpeed(0), 0);
  assert.equal(launchSpeed(1), SPEED_CAP_PM_FS);
  close(launchSpeed(0.5), Math.sqrt(63) - 1);
  close(launchSpeed(0.3, 100), Math.exp(0.3 * Math.log(101)) - 1); // sandboxFieldAim.js formula
  assert.equal(launchSpeed(2), SPEED_CAP_PM_FS);
  assert.equal(launchSpeed(1, 10), 10);
  for (const bad of [-1, NaN, undefined]) assert.equal(launchSpeed(bad), 0);
  assert.equal(launchSpeed(1, 0), 0);
});

test('clampVelocity keeps short vectors and shortens long ones along their direction', () => {
  assert.deepEqual(clampVelocity(3, 4, 62), { dvx: 3, dvy: 4 });
  const { dvx, dvy } = clampVelocity(300, -400);
  close(Math.hypot(dvx, dvy), SPEED_CAP_PM_FS);
  close(dvx / dvy, -0.75);
  assert.deepEqual(clampVelocity(Infinity, 1), { dvx: 0, dvy: 0 });
  assert.deepEqual(clampVelocity(1, NaN), { dvx: 0, dvy: 0 });
  assert.deepEqual(clampVelocity(5, 5, 0), { dvx: 0, dvy: 0 });
});

test('Property 7: the Finger_Speed_Map is non-decreasing and never above the Speed_Cap', () => {
  const speed = fc.oneof(val(0, 2e4), fc.double({ noNaN: true }));
  fc.assert(
    fc.property(speed, speed, val(0.05, 5), val(0.01, 1), cap, (a, b, ppm, timeScale, c) => {
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const vLo = fingerSpeedToPmFs(lo, ppm, { timeScale, cap: c });
      const vHi = fingerSpeedToPmFs(hi, ppm, { timeScale, cap: c });
      assert.ok(vLo >= 0 && vLo <= vHi && vHi <= c, `${vLo} ${vHi} cap ${c}`);
    }),
    { numRuns: 500 },
  );
});

test('Property 7: the Slingshot launch speed is non-decreasing in pull-back and capped', () => {
  const frac = fc.oneof(val(0, 1), fc.double({ noNaN: true }));
  fc.assert(
    fc.property(frac, frac, cap, (a, b, c) => {
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const vLo = launchSpeed(lo, c);
      const vHi = launchSpeed(hi, c);
      assert.ok(vLo >= 0 && vLo <= vHi && vHi <= c, `${vLo} ${vHi} cap ${c}`);
    }),
    { numRuns: 500 },
  );
});

test('Property 7: every clamped velocity is within the Speed_Cap', () => {
  const comp = fc.oneof(val(-1e4, 1e4), fc.double({ noNaN: true }));
  fc.assert(
    fc.property(comp, comp, cap, (x, y, c) => {
      const { dvx, dvy } = clampVelocity(x, y, c);
      assert.ok(Math.hypot(dvx, dvy) <= c, `|(${dvx}, ${dvy})| > ${c}`);
    }),
    { numRuns: 1000 },
  );
});
