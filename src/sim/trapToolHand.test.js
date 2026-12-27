/**
 * Force_Hand pointer motion (canvas-first-ui task 19.17): the critical
 * damping of a grab from the trapped mass, the trapped mass from the
 * snapshot atoms, the pointer-velocity target over its sample window through
 * the Finger_Speed_Map and the Speed_Cap, and the settle that zeroes it when
 * the pointer stops. Plus Property 7 for the target velocity: whatever the
 * samples, it never exceeds the Speed_Cap.
 * **Validates: Requirements 11.2, 11.3, 27.2, 27.3, 27.7**
 */
// Feature: canvas-first-ui, Property 7: Gesture-injected velocity stays within the Speed_Cap
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  MIN_WINDOW_MS,
  SETTLE_MS,
  VELOCITY_WINDOW_MS,
  createHandMotion,
  dampingFor,
  pointerVelocity,
  trapMassU,
} from '#sim/trapToolHand.js';

const close = (a, b, msg) =>
  assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);
const s = (t, x, y) => ({ t, x, y });

test('damping 2ζ√(k·M) and the trapped mass with the integrator floor of 1 u', () => {
  close(dampingFor(0.16, 1, 1.008), 2 * Math.sqrt(0.16 * 1.008), 'H');
  close(dampingFor(0.16, 1, 0.2), 2 * Math.sqrt(0.16), 'floor');
  const atoms = [
    { id: 1, mass: 15.999 },
    { id: 2, mass: 1.008 },
    { id: 3, mass: 0.5 },
  ];
  close(trapMassU(1, atoms), 15.999, 'atom');
  close(trapMassU([1, 2, 2], atoms), 15.999 + 2 * 1.008, 'ids as given');
  close(trapMassU([3, 99], atoms), 2, 'below 1 u and unknown ids count 1 u');
});

test('pointer velocity: window displacement over its duration, wall → sim time, Speed_Cap', () => {
  const v = pointerVelocity([s(0, 0, 0), s(500, 450, 0), s(1000, 900, 0)]); // 900 pm/s at 1×
  close(v.vx, 10, 'vx');
  close(v.vy, 0, 'vy');
  const slow = pointerVelocity([s(0, 0, 0), s(1000, 0, -90)], { timeScale: 0.5 });
  close(slow.vy, -2, 'slow motion');
  const capped = pointerVelocity([s(0, 0, 0), s(20, 3000, 4000)], { cap: 5 });
  close(Math.hypot(capped.vx, capped.vy), 5, 'Speed_Cap');
  close(capped.vx / capped.vy, 0.75, 'direction kept');
  const burst = pointerVelocity([s(10, 0, 0), s(10, 9, 0)]); // coalesced samples
  close(burst.vx, 9 / (MIN_WINDOW_MS / 1000) / 90, 'shortest window');
  assert.deepEqual(pointerVelocity([s(0, 5, 5), s(30, 5, 5)]), { vx: 0, vy: 0 });
  assert.deepEqual(pointerVelocity([s(0, NaN, 0), s(30, 5, 5)]), { vx: 0, vy: 0 });
});

test('motion: damped grabs start at rest, moves use the window, a stop settles, drop cancels', () => {
  const clock = { t: 0 };
  const timers = new Map();
  let next = 1;
  const timer = {
    set: (fn, ms) => (assert.equal(ms, SETTLE_MS), timers.set(next, fn), next++),
    clear: (h) => timers.delete(h),
  };
  const m = createHandMotion({ now: () => clock.t, timer, massOf: () => 4, speed: () => ({}) });
  assert.equal(m.grab(1, { k: 0.05 }, 7, s(0, 0, 0)), null, 'an undamped Tool');
  assert.equal(
    m.move(1, s(0, 1, 1), () => {}),
    null,
    'not tracked',
  );
  const g = m.grab(1, { k: 0.16, zeta: 1 }, 7, { x: 0, y: 0 });
  close(g.c, 1.6, 'c = 2√(0.16·4)');
  assert.deepEqual([g.vx, g.vy], [0, 0]);
  const settled = [];
  for (const [t, x] of [
    [20, 18],
    [40, 36],
    [60, 54],
    [80, 72],
  ]) {
    clock.t = t;
    const v = m.move(1, { x, y: 0 }, () => settled.push(t));
    close(v.vx, 10, `t ${t}`); // 0.9 pm/ms throughout
  }
  assert.ok(VELOCITY_WINDOW_MS < 80, 'the oldest samples left the window');
  assert.equal(timers.size, 1);
  const [[h, fire]] = timers;
  timers.delete(h);
  fire();
  assert.deepEqual(settled, [80], 'only the last move settles');
  clock.t = 1080;
  close(
    m.move(1, { x: 162, y: 0 }, () => {}).vx,
    1,
    'after a settle the window restarts at the last point',
  );
  m.drop(1);
  assert.equal(timers.size, 0);
});

test('Property 7: the Force_Hand target velocity never exceeds the Speed_Cap', () => {
  const sample = fc.record({
    t: fc.double({ min: 0, max: 1e4, noNaN: true }),
    x: fc.double({ min: -1e7, max: 1e7, noNaN: true }),
    y: fc.double({ min: -1e7, max: 1e7, noNaN: true }),
  });
  // A cap of exactly 0, or one well above the subnormal range: at a subnormal cap such as
  // 1.5e-323 the vector's components round to a 5e-324 grid, so |v| can exceed the cap by
  // a grid step (2e-323) that no relative tolerance covers.
  const cap = fc.oneof(
    fc.constant(0),
    fc.double({ min: 1e-9, max: 500, noNaN: true, noDefaultInfinity: true }),
  );
  const opts = fc.record({
    timeScale: fc.double({ min: 1e-3, max: 2, noNaN: true, noDefaultInfinity: true }),
    cap,
  });
  fc.assert(
    fc.property(fc.array(sample, { minLength: 2, maxLength: 6 }), opts, (samples, o) => {
      samples.sort((a, b) => a.t - b.t);
      const { vx, vy } = pointerVelocity(samples, o);
      assert.ok(Number.isFinite(vx) && Number.isFinite(vy), `${vx} ${vy}`);
      assert.ok(
        Math.hypot(vx, vy) <= o.cap * (1 + 1e-12),
        `|v| ${Math.hypot(vx, vy)} cap ${o.cap}`,
      );
    }),
    { numRuns: 300 },
  );
});
