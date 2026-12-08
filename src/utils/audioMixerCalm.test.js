/**
 * The Calm_Preset and the `ui.audio` round trip (task 17.5) over the fake
 * AudioContext: the Calm curve is gentler than the standard one; Calm caps
 * the master and every Mixer_Channel (never raising one, Property 37, task
 * 26.6) and couples on that curve at once; turning it off restores the
 * levels from before and the standard curve; and the stored state comes back
 * on reload without the mutes, with audio off.
 *
 * **Validates: Requirements 17.4, 23.1, 23.16, 23.19, 33.36, 33.38**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { COUPLING, couplingLevel } from './audioAmbience.js';
import { levelCeiling } from './audioChannels.js';
import { CALM_CURVE, CALM_LEVELS, mixerNext } from './audioMixer.js';
import { AUDIO_DEFAULTS, LEVEL_NAMES } from './audioPrefs.js';
import { DEFAULT_LEVELS, memoryStorage, mixerRig } from './audioMixerKit.js';

const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('the Calm_Preset curve is gentler: never above the standard curve, monotone, capped at 0.6', () => {
  near(couplingLevel(300, CALM_CURVE), 0.355, 1e-3);
  near(couplingLevel(1000, CALM_CURVE), 0.555, 1e-3);
  assert.equal(couplingLevel(1300, CALM_CURVE), 0.6);
  let prev = 0;
  for (let T = 0; T <= 2e4; T += 7.3) {
    const l = couplingLevel(T, CALM_CURVE);
    assert.ok(l >= prev && l <= CALM_CURVE.cap && l <= couplingLevel(T), `T ${T}`);
    prev = l;
  }
});

test('Calm caps the faders and couples on CALM_CURVE at once; off restores the faders and curve', () => {
  const { engine, mixer, gesture, run, master, reader } = mixerRig();
  gesture();
  run(60, 300);
  near(master(), 0.8 * couplingLevel(300), 1e-6);
  const on = mixer.set({ preset: true });
  assert.deepEqual([on.preset, engine.levels()], [true, { ...CALM_LEVELS }]);
  assert.equal(reader().curve, CALM_CURVE);
  near(master(), CALM_LEVELS.master * couplingLevel(300, CALM_CURVE), 1e-6);
  mixer.set({ formed: 0.1 }); // a fader move keeps the preset and its curve
  assert.equal(reader().curve, CALM_CURVE);
  const off = mixer.set({ preset: false });
  assert.deepEqual([off.preset, engine.levels()], [false, DEFAULT_LEVELS], 'the pre-Calm faders');
  assert.equal(reader().curve, COUPLING);
  near(master(), 0.8 * couplingLevel(300), 1e-6);
  const quiet = { ...AUDIO_DEFAULTS, master: 0.2, formed: 0.1, noise: 0.5 };
  const calm = mixerNext(quiet, { preset: true });
  const got = [calm.master, calm.formed, calm.clicks, calm.noise];
  assert.deepEqual(got, [0.2, 0.1, CALM_LEVELS.clicks, 0], 'never raises');
});

/** Property 37 (the Calm part). **Validates: Requirements 33.36** */
test('Calm never raises the master or a channel, and caps each at its CALM_LEVELS value', () => {
  const level = (/** @type {string} */ k) =>
    fc.double({ min: 0, max: levelCeiling(k), noNaN: true });
  const levels = fc.record(Object.fromEntries(LEVEL_NAMES.map((k) => [k, level(k)])));
  fc.assert(
    fc.property(levels, (lv) => {
      const before = { ...AUDIO_DEFAULTS, ...lv };
      const calm = mixerNext(before, { preset: true });
      for (const k of LEVEL_NAMES) {
        assert.ok(calm[k] <= before[k], `${k} raised`);
        assert.equal(calm[k], Math.min(before[k], CALM_LEVELS[k]), k);
      }
    }),
    { numRuns: 200 },
  );
});

test('ui.audio round-trips without the mute; on reload audio is off and unmuted', () => {
  const storage = memoryStorage();
  const first = mixerRig(storage);
  first.gesture();
  first.mixer.set({ pad: 0.1, scale: 'minorPentatonic', key: 'A', tempCoupling: false });
  first.mixer.set({ preset: true, mute: true, mutes: { cue: true } });
  const stored = JSON.parse(storage.map.get('ui.audio'));
  assert.deepEqual(Object.keys(stored), Object.keys(AUDIO_DEFAULTS), 'no mute, no enable flag');
  const levels = { ...CALM_LEVELS, pad: 0.1 }; // under the pad's Calm cap, so Calm keeps it
  const again = mixerRig(storage);
  assert.deepEqual(again.mixer.state(), {
    ...levels,
    scale: 'minorPentatonic',
    key: 'A',
    tempCoupling: false,
    preset: true,
    arm: false,
    mute: false,
    mutes: {},
  });
  const { engine } = again;
  assert.deepEqual([engine.enabled, engine.context, again.made.length], [false, null, 0]);
  again.gesture();
  assert.deepEqual([engine.levels(), again.reader().curve], [levels, CALM_CURVE]);
  again.mixer.set({ preset: false });
  assert.deepEqual(engine.levels(), levels, 'after a reload there is nothing to restore');
  assert.equal(again.reader().curve, COUPLING);
});
