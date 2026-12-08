/**
 * The Canvas_LOD frame budget (canvas-first-ui task 31.3, Req 41.4, 41.5, 18.2, 18.3; design
 * §34): it holds while it measures, leaves the warm-up out, checks the trimmed frame rate of a
 * full window against the Req 18 target of the scene's class less the tolerance, and once a
 * check fails it latches (the hysteresis) and says why. Frame intervals are injected.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOD_BUDGET, floorFps, lodBudget, trimmedFps } from '#sim/splat/splatLodBudget.js';

const CFG = { ...LOD_BUDGET, warmup: 5, window: 10, trim: 0.1 };
/** Feed `n` frames of `dt` ms for a scene of `atoms` atoms; the frames on which it latched. */
const feed = (b, n, dt, atoms = 192) => {
  const latched = [];
  for (let i = 0; i < n; i++) if (b.note(dt, atoms)) latched.push(i);
  return latched;
};

test('the floors are the Req 18 targets of the scene class, less the 5 % tolerance', () => {
  assert.equal(floorFps(192), 57);
  assert.equal(floorFps(LOD_BUDGET.heavyAtoms), 57);
  assert.equal(floorFps(384), 28.5);
  assert.equal(trimmedFps([16, 16, 16, 100], 0.25), 62.5, 'the slowest share left out');
  assert.equal(trimmedFps([20, 20], 0), 50);
});

test('holds at 60 fps; under the target it holds while measuring, then latches with the reason', () => {
  const ok = lodBudget(CFG);
  assert.deepEqual(feed(ok, 200, 1000 / 60), []);
  assert.equal(ok.holds(), true);
  assert.ok(Math.abs(ok.get().fps - 60) < 1e-9);

  const slow = lodBudget(CFG);
  assert.deepEqual([slow.holds(), slow.get().over], [true, ''], 'holds before any frame');
  assert.deepEqual(feed(slow, CFG.warmup + CFG.window - 1, 25), [], 'warm-up and a part window');
  assert.equal(slow.holds(), true, 'still measuring: the clouds draw');
  assert.equal(slow.note(25, 192), true, 'the first full window latches it');
  assert.equal(slow.holds(), false);
  assert.equal(slow.get().over, '40.0 fps < 57.0 fps over 10 frames');
  assert.deepEqual(feed(slow, 100, 1000 / 60), [], 'latched: fast frames do not bring it back');
  assert.equal(slow.holds(), false);
});

test('the warm-up and the trimmed slow frames do not fail it; the heavy class takes 30 fps', () => {
  const b = lodBudget(CFG);
  feed(b, CFG.warmup, 200); // cache fills right after a scene load
  for (let i = 0; i < 50; i++) b.note(i % 10 ? 1000 / 60 : 80, 192); // one GC pause in ten
  assert.equal(b.holds(), true);
  const heavy = lodBudget(CFG);
  feed(heavy, 100, 1000 / 31, 384);
  assert.equal(heavy.holds(), true, '31 fps holds for the ~400-atom class');
  feed(heavy, 100, 1000 / 27, 384);
  assert.equal(heavy.holds(), false);
  assert.match(heavy.get().over, /^27\.0 fps < 28\.5 fps/);
});

test('a frame with no interval (the first after the glow) is not counted', () => {
  const b = lodBudget({ ...CFG, warmup: 0, window: 1, fps: Infinity });
  assert.equal(b.note(NaN, 192), false);
  assert.equal(b.holds(), true);
  assert.equal(b.note(16, 192), true);
});
