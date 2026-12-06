/**
 * Master_Bus (task 17.1): the limiter configuration (threshold, knee, ratio,
 * attack, release), the fixed output gain and the ceiling, the graph order
 * Mixer_Channel (task 26.6) → submix → master → output gain (task 26.6
 * retune) → limiter → makeup trim (task 26.6) → ceiling →
 * Soft_Start fade (task 26.5) → destination with a meter on each channel and
 * the output, the ceiling curve's bound, the base/√N events-submix law, and
 * the bus gain targets for mute, enable and the channel mutes.
 *
 * **Validates: Requirements 23.5, 23.13, 23.14, 33.24, 33.29, 33.32, 33.33**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CEILING,
  CEILING_DB,
  CEILING_KNEE,
  LIMITER,
  OUTPUT_DB,
  OUTPUT_GAIN,
  SUBMIXES,
  buildMasterBus,
  busGains,
  ceilingCurve,
  eventGain,
  makeupDb,
  makeupTrim,
} from './audioBus.js';
import { CHANNELS, CHANNEL_NAMES, MIX_DEFAULTS } from './audioChannels.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';

test('the limiter: a threshold under the ceiling knee, a hard knee, the 20:1 maximum ratio, a fast attack', () => {
  assert.ok(Object.isFrozen(LIMITER));
  assert.equal(LIMITER.ratio, 20, 'the DynamicsCompressorNode maximum');
  assert.equal(LIMITER.knee, 0);
  const knee = 20 * Math.log10(CEILING_KNEE * CEILING); // −3.5 dBFS
  assert.ok(
    LIMITER.threshold < knee && LIMITER.threshold >= -24,
    `threshold ${LIMITER.threshold} dB`,
  );
  assert.ok(OUTPUT_DB > 0 && Math.abs(OUTPUT_GAIN - 10 ** (OUTPUT_DB / 20)) < 1e-12);
  assert.ok(LIMITER.attack > 0 && LIMITER.attack <= 0.005, `attack ${LIMITER.attack} s`);
  assert.ok(LIMITER.release > 0 && LIMITER.release <= 1, `release ${LIMITER.release} s`);
  assert.equal(CEILING_DB, -1);
  assert.ok(Math.abs(CEILING - 0.891) < 1e-3 && CEILING < 1);
});

test('the graph: channels → submixes → master → output → limiter → trim → ceiling → fade → destination, silent at first', () => {
  const ctx = fakeAudioContext();
  const bus = /** @type {any} */ (buildMasterBus(/** @type {any} */ (ctx)));
  const [comp] = nodesOf(ctx, 'compressor');
  const [shaper] = nodesOf(ctx, 'waveshaper');
  const { fade, trim, output } = bus;
  assert.equal(bus.limiter, comp);
  for (const k of Object.keys(LIMITER)) assert.equal(comp[k].value, LIMITER[k], k);
  assert.deepEqual(shaper.curve, ceilingCurve());
  assert.deepEqual(
    [bus.master.outputs, output.outputs, comp.outputs, trim.outputs, shaper.outputs],
    [[output], [comp], [trim], [shaper], [fade]],
  );
  assert.equal(fade.outputs[0], ctx.destination);
  assert.equal(output.gain.value, OUTPUT_GAIN, 'the output gain: fixed, before the limiter');
  assert.equal(trim.gain.value, makeupTrim(), 'the makeup trim: a fixed gain after the limiter');
  assert.deepEqual(Object.keys(bus.submix), [...SUBMIXES]);
  for (const name of SUBMIXES) {
    assert.deepEqual(bus.submix[name].outputs, [bus.master], name);
    assert.equal(bus.submix[name].gain.value, 0);
  }
  assert.deepEqual(Object.keys(bus.channel), [...CHANNEL_NAMES]);
  for (const name of CHANNEL_NAMES) {
    const g = bus.channel[name];
    assert.deepEqual(g.outputs, [bus.submix[CHANNELS[name].submix], bus.meter[name]], name);
    assert.deepEqual([g.gain.value, bus.meter[name].kind], [0, 'analyser'], name);
    assert.equal(bus.input(name), g);
  }
  assert.equal(bus.meter.master, fade.outputs[1], 'the output meter is tapped after the fade');
  assert.deepEqual(
    [bus.input('bogus'), bus.input(undefined, 'collisions')],
    [bus.channel.formed, bus.channel.clicks],
  );
  assert.deepEqual([bus.master.gain.value, fade.gain.value], [0, 0]);
  assert.equal(nodesOf(ctx, 'gain').length, 4 + SUBMIXES.length + CHANNEL_NAMES.length);
  assert.equal(nodesOf(ctx, 'buffersource').length, 0, 'no noise source in the default graph');
});

test('the makeup trim cancels the limiter makeup gain: 0.6 × 4 dB × (1 − 1/20) = 2.28 dB', () => {
  assert.ok(Math.abs(makeupDb() - 2.28) < 1e-12, `${makeupDb()} dB`);
  assert.ok(Math.abs(makeupTrim() - 10 ** (-2.28 / 20)) < 1e-12);
  assert.ok(Math.abs(makeupTrim() - 0.769) < 1e-3);
  const cp18 = { threshold: -12, ratio: 20 }; // checkpoint 18 and task 26.6's settings
  assert.ok(Math.abs(makeupDb(cp18) - 6.84) < 1e-12 && Math.abs(makeupTrim(cp18) - 0.455) < 1e-3);
  assert.equal(makeupTrim({ threshold: 0, ratio: 20 }), 1, 'no compression, no trim');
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

test('bus gains: the master is its level × coupling only while enabled and unmuted; submixes are √N; channels their levels', () => {
  const levels = { ...MIX_DEFAULTS, pad: 0.3, clicks: 0.9 };
  const base = busGains({ levels, enabled: true, muted: false });
  const { master, ...channels } = levels;
  assert.deepEqual(base, { master, ambience: 1, events: 1, collisions: 1, channels });
  assert.equal(busGains({ levels, enabled: true, muted: true }).master, 0);
  assert.equal(busGains({ levels, enabled: true, mutes: { master: true } }).master, 0);
  assert.equal(busGains({ levels, enabled: false, muted: false }).master, 0);
  assert.equal(busGains({ levels, enabled: true, muted: false, coupling: 0.5 }).master, 0.4);
  assert.equal(busGains({ levels, enabled: true, muted: true, coupling: 0.5 }).master, 0);
  const g = busGains({ levels, enabled: true, counts: { events: 4, collisions: 16 } });
  assert.deepEqual([g.events, g.collisions, g.ambience], [0.5, 0.25, 1]);
  const muted = busGains({ levels, enabled: true, mutes: { pad: true, noise: true } });
  assert.deepEqual([muted.channels.pad, muted.channels.clicks, muted.master], [0, 0.9, 0.8]);
});
