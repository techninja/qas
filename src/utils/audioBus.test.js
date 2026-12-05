/**
 * Master_Bus (task 17.1): the limiter configuration (threshold, knee, ratio,
 * attack, release) and the ceiling, the graph order submix → master →
 * limiter → ceiling → destination, the ceiling curve's bound, the base/√N
 * events-submix law, and the bus gain targets for mute and enable.
 *
 * **Validates: Requirements 23.5, 23.13, 23.14**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CEILING,
  CEILING_DB,
  CEILING_KNEE,
  LIMITER,
  SUBMIXES,
  buildMasterBus,
  busGains,
  ceilingCurve,
  eventGain,
} from './audioBus.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';

test('the limiter: a low threshold, a hard knee, the 20:1 maximum ratio, a fast attack', () => {
  assert.ok(Object.isFrozen(LIMITER));
  assert.equal(LIMITER.ratio, 20, 'the DynamicsCompressorNode maximum');
  assert.equal(LIMITER.knee, 0);
  assert.ok(
    LIMITER.threshold <= -6 && LIMITER.threshold >= -24,
    `threshold ${LIMITER.threshold} dB`,
  );
  assert.ok(LIMITER.attack > 0 && LIMITER.attack <= 0.005, `attack ${LIMITER.attack} s`);
  assert.ok(LIMITER.release > 0 && LIMITER.release <= 1, `release ${LIMITER.release} s`);
  assert.equal(CEILING_DB, -1);
  assert.ok(Math.abs(CEILING - 0.891) < 1e-3 && CEILING < 1);
});

test('the graph: every submix → master → limiter → ceiling → destination, all silent at first', () => {
  const ctx = fakeAudioContext();
  const bus = buildMasterBus(/** @type {any} */ (ctx));
  const [comp] = nodesOf(ctx, 'compressor');
  const [shaper] = nodesOf(ctx, 'waveshaper');
  assert.equal(bus.limiter, comp);
  for (const k of Object.keys(LIMITER)) assert.equal(comp[k].value, LIMITER[k], k);
  assert.deepEqual(shaper.curve, ceilingCurve());
  assert.deepEqual(
    [bus.master.outputs, comp.outputs, shaper.outputs],
    [[comp], [shaper], [ctx.destination]],
  );
  assert.deepEqual(Object.keys(bus.submix), [...SUBMIXES]);
  for (const name of SUBMIXES) {
    assert.deepEqual(/** @type {any} */ (bus.submix[name]).outputs, [bus.master], name);
    assert.equal(bus.submix[name].gain.value, 0);
  }
  assert.equal(bus.master.gain.value, 0);
  assert.equal(nodesOf(ctx, 'gain').length, 1 + SUBMIXES.length);
});

test('the ceiling curve never leaves ±CEILING, is odd and non-decreasing, and is the identity below the knee', () => {
  const curve = ceilingCurve();
  const n = curve.length;
  assert.equal(curve[(n - 1) / 2], 0);
  for (let i = 0; i < n; i++) {
    const x = (2 * i - (n - 1)) / (n - 1);
    assert.ok(Math.abs(curve[i]) <= CEILING, `|curve(${x})| = ${Math.abs(curve[i])}`);
    assert.equal(curve[i] + curve[n - 1 - i], 0, `odd at ${x}`);
    if (i > 0) assert.ok(curve[i] >= curve[i - 1], `non-decreasing at ${x}`);
    if (Math.abs(x) <= CEILING_KNEE * CEILING) assert.equal(curve[i], Math.fround(x));
  }
  // A hot curve still caps: a ceiling of 0.5 with no linear part.
  assert.ok(ceilingCurve(101, 0.5, 0).every((y) => Math.abs(y) <= 0.5));
});

test('eventGain is base/√N: per-voice gain non-increasing, summed gain sub-linear', () => {
  assert.deepEqual(
    [eventGain(0), eventGain(1), eventGain(4), eventGain(16, 0.8)],
    [1, 1, 0.5, 0.2],
  );
  assert.equal(eventGain(NaN), 1);
  for (let n = 2; n <= 64; n++) {
    assert.ok(eventGain(n) <= eventGain(n - 1), `per-voice at ${n}`);
    const sum = n * eventGain(n);
    assert.ok(sum >= (n - 1) * eventGain(n - 1) && sum <= n, `summed at ${n}`);
  }
});

test('bus gains: the master is its level × coupling only while enabled and unmuted; event submixes follow √N', () => {
  const levels = { master: 0.8, ambience: 0.5, events: 0.6, collisions: 0.4 };
  assert.deepEqual(busGains({ levels, enabled: true, muted: false }), levels);
  assert.equal(busGains({ levels, enabled: true, muted: true }).master, 0);
  assert.equal(busGains({ levels, enabled: false, muted: false }).master, 0);
  assert.equal(busGains({ levels, enabled: true, muted: false, coupling: 0.5 }).master, 0.4);
  assert.equal(busGains({ levels, enabled: true, muted: true, coupling: 0.5 }).master, 0);
  const g = busGains({
    levels,
    enabled: true,
    muted: false,
    counts: { events: 4, collisions: 16 },
  });
  assert.deepEqual([g.events, g.collisions, g.ambience], [0.3, 0.1, 0.5]);
});
