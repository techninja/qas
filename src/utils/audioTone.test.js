/**
 * Audio_Engine voices (task 17.1): the ADSR envelope math, its AudioParam
 * schedule (the same piecewise-linear curve), and the oscillator voice wiring
 * and steal fade, over the fake AudioContext.
 *
 * **Validates: Requirements 23.1, 23.10**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  DEFAULT_ADSR,
  MIN_ATTACK,
  MIN_RELEASE,
  STEAL_FADE,
  envelopeAt,
  envelopeLength,
  makeAdsr,
  scheduleEnvelope,
  startTone,
} from './audioTone.js';
import { fakeAudioContext, fakeParam, paramAt } from './audioTestKit.js';

/** Any envelope makeAdsr would keep (decay > 0, so the curve is continuous). */
const adsr = fc.record({
  attack: fc.double({ min: MIN_ATTACK, max: 0.5, noNaN: true }),
  decay: fc.double({ min: 0.001, max: 0.5, noNaN: true }),
  sustain: fc.double({ min: 0, max: 1, noNaN: true }),
  hold: fc.double({ min: 0, max: 0.5, noNaN: true }),
  release: fc.double({ min: MIN_RELEASE, max: 0.5, noNaN: true }),
});
const peak = fc.double({ min: 0, max: 1, noNaN: true });

test('the envelope stages: a ramp to the peak, a decay to the sustain, a hold, a release to 0', () => {
  const env = { attack: 0.0625, decay: 0.125, sustain: 0.5, hold: 0.25, release: 0.125 };
  assert.equal(envelopeLength(env), 0.5625);
  const at = (/** @type {number} */ t) => +envelopeAt(t, env, 0.8).toFixed(12);
  assert.deepEqual(
    [-1, 0, 0.03125, 0.0625, 0.125, 0.1875, 0.3, 0.4375, 0.5, 0.5625, 2, NaN].map(at),
    [0, 0, 0.4, 0.8, 0.6, 0.4, 0.4, 0.4, 0.2, 0, 0, 0],
  );
});

test('makeAdsr clamps every stage and fills the missing ones', () => {
  assert.deepEqual(makeAdsr(), { ...DEFAULT_ADSR });
  assert.deepEqual(makeAdsr({ attack: 0, decay: -1, sustain: 2, hold: NaN, release: 0 }), {
    attack: MIN_ATTACK,
    decay: 0,
    sustain: 1,
    hold: DEFAULT_ADSR.hold,
    release: MIN_RELEASE,
  });
  assert.equal(makeAdsr({ hold: 99 }).hold, 10);
});

test('the envelope stays in [0, peak] and is 0 outside [0, length]', () => {
  fc.assert(
    fc.property(adsr, peak, fc.double({ min: -1, max: 3, noNaN: true }), (env, p, t) => {
      const v = envelopeAt(t, env, p);
      assert.ok(v >= 0 && v <= p, `${v} outside [0, ${p}]`);
      if (t <= 0 || t >= envelopeLength(env)) assert.equal(v, 0);
    }),
  );
});

test('the scheduled AudioParam curve is the envelope math, shifted to t0', () => {
  fc.assert(
    fc.property(
      adsr,
      peak,
      fc.double({ min: 0, max: 10, noNaN: true }),
      fc.double({ min: -0.1, max: 1.7, noNaN: true }),
      (env, p, t0, dt) => {
        const param = fakeParam(0);
        const end = scheduleEnvelope(/** @type {any} */ (param), t0, env, p);
        assert.ok(Math.abs(end - t0 - envelopeLength(env)) < 1e-9);
        const t = t0 + dt;
        assert.ok(Math.abs(paramAt(param, t) - envelopeAt(t - t0, env, p)) < 1e-9, `at t0+${dt}`);
      },
    ),
  );
});

test('startTone wires oscillator → envelope gain → dest and stops after the release', () => {
  const ctx = fakeAudioContext({ currentTime: 1 });
  const dest = ctx.createGain();
  const env = { attack: 0.0625, decay: 0.125, sustain: 0.5, hold: 0.25, release: 0.125 };
  const v = startTone(/** @type {any} */ (ctx), dest, {
    freq: 400,
    glide: 2,
    type: 'triangle',
    peak: 0.5,
    env,
  });
  const osc = /** @type {any} */ (v.osc);
  assert.equal(osc.type, 'triangle');
  assert.deepEqual([osc.outputs, /** @type {any} */ (v.amp).outputs], [[v.amp], [dest]]);
  assert.equal(v.end, 1.5625);
  assert.deepEqual([osc.started, osc.stops], [1, [1.5625 + MIN_RELEASE]]);
  assert.equal(paramAt(/** @type {any} */ (v.amp.gain), 1.0625), 0.5);
  assert.equal(paramAt(/** @type {any} */ (v.amp.gain), 1.3), 0.25);
  // The pitch glides exponentially to freq·glide over the sounding part.
  assert.deepEqual(osc.frequency.calls, [
    ['set', 400, 1],
    ['exp', 800, 1.4375],
  ]);
});

test('a stolen voice holds its level, fades over STEAL_FADE, and stops early', () => {
  const ctx = fakeAudioContext();
  const v = startTone(/** @type {any} */ (ctx), ctx.createGain(), {
    freq: 300,
    peak: 0.4,
    env: {},
  });
  v.fade(0.05);
  const gain = /** @type {any} */ (v.amp.gain);
  assert.deepEqual(gain.calls.slice(-2), [
    ['hold', undefined, 0.05],
    ['linear', 0, 0.05 + STEAL_FADE],
  ]);
  assert.equal(/** @type {any} */ (v.osc).stops.at(-1), 0.05 + STEAL_FADE + MIN_RELEASE);
  // No glide: a single frequency set; a non-finite pitch falls back to 440 Hz.
  assert.equal(/** @type {any} */ (v.osc).frequency.calls.length, 1);
  const w = startTone(/** @type {any} */ (ctx), ctx.createGain(), {
    freq: NaN,
    peak: 0.4,
    env: {},
  });
  assert.deepEqual(/** @type {any} */ (w.osc).frequency.calls, [['set', 440, 0]]);
});
