/**
 * The Ambient_Bed as the Element_Chord pad (task 26.2), per Snapshot over the
 * fake AudioContext: a tonal pad on the ambience submix with no noise source
 * by default, brighter and quicker as T rises through the unchanged
 * coupling curve, ducked while an event voice sounds, hushed by a paused
 * Snapshot and ended by a reset; the noise texture is opt-in and no
 * temperature drives its density.
 *
 * **Validates: Requirements 33.2, 33.3, 33.4, 33.5, 33.6**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOISE_HEAT, couplingLevel, heat } from './audioAmbience.js';
import { BED_RATE } from './audioAmbienceBed.js';
import { FADER, near, rig } from './audioAmbienceKit.js';
import { chordCutoff, chordRate, duckGain } from './audioChord.js';
import { AUDIO_DEFAULTS } from './audioPrefs.js';
import { lastTarget } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

test('per Snapshot: a tonal pad on ambience, brighter and quicker hot; no noise source', () => {
  const [cold, warm, hot] = [0, 300, 3000].map((T) => {
    const r = rig();
    return { r, got: r.run(60, T).ambient, T };
  });
  assert.equal(cold.r.master(), 0, 'silent at 0 K: the coupling closes the master');
  for (const { r, got, T } of [cold, warm, hot]) {
    const chord = got.chord.map((/** @type {any} */ n) => [n.el, n.count]);
    assert.deepEqual(chord, [
      [0, 2],
      [3, 1],
    ]);
    assert.equal(r.pad().notes.length, 2, 'one oscillator per chord note, H and O');
    assert.deepEqual([got.cutoff, got.rate], [chordCutoff(heat(T)), chordRate(heat(T))]);
    assert.equal(lastTarget(r.pad().lp.frequency), got.cutoff);
    assert.equal(r.grains().length, 0, 'no broadband-noise source (Req 33.2)');
  }
  near(warm.r.master(), FADER * couplingLevel(300), 1e-12);
  near(hot.r.master(), FADER, 1e-12);
  assert.ok(cold.got.cutoff < warm.got.cutoff && warm.got.cutoff < hot.got.cutoff, 'brighter');
  assert.ok(cold.got.rate < warm.got.rate && warm.got.rate < hot.got.rate, 'quicker');
  const off = rig({ ...AUDIO_DEFAULTS, tempCoupling: false });
  const got = off.run(30, 300).ambient;
  assert.equal(off.master(), FADER, 'coupling off: the fader alone');
  assert.equal(got.cutoff, chordCutoff(heat(300)), 'the pad still follows T');
});

test('the pad ducks by CHORD_DUCK while an event voice sounds, then releases', () => {
  const r = rig();
  r.run(10, 300);
  const tone = { freq: 440, type: 'sine', peak: 0.1, env: { attack: 0.01, release: 0.05 } };
  const voice = /** @type {any} */ (r.engine.play({ bus: 'events', energy: 400, tone }));
  assert.equal(r.step(300).ambient.ducked, true);
  assert.equal(lastTarget(r.pad().duck.gain), duckGain());
  r.ctx.currentTime = voice.end + 0.01;
  assert.equal(r.step(300).ambient.ducked, false, 'the voice ended');
  assert.equal(lastTarget(r.pad().duck.gain), 1);
});

test('a frame-0 Snapshot keeps the reading; a paused Snapshot hushes the pad; reset ends it', () => {
  const r = rig();
  r.run(30, 1000);
  const level = r.master();
  r.ctx.currentTime += 1 / 60;
  r.audio.frame(fakeSnapshot({ frame: 0, atoms: [{ id: 1 }] }));
  assert.equal(r.master(), level, 'no dip to 0 K on a frame-0 Snapshot');
  const paused = r.run(1, 1000, { paused: true }).ambient;
  assert.deepEqual([paused.rate, r.master()], [0, level], 'paused: no movement');
  for (const o of r.pad().notes) {
    const amp = o.outputs[0].kind === 'biquad' ? o.outputs[0].outputs[0] : o.outputs[0];
    assert.equal(lastTarget(amp.gain), 0, 'hushed');
  }
  r.run(5, 1000);
  r.audio.reset();
  assert.ok(
    r.pad().notes.every((o) => o.stops.length === 1),
    'reset fades and stops the pad',
  );
  assert.equal(r.step(300).ambient.temp, 300, 'a fresh reading after reset');
});

test('the noise texture is opt-in: built only once raised, at a fixed density', () => {
  const [warm, hot] = [300, 3000].map((T) => {
    const r = rig();
    r.run(10, T);
    assert.equal(r.grains().length, 0, 'none by default');
    r.audio.setNoise(0.5);
    r.run(60, T);
    return r;
  });
  const n = warm.grains().length;
  assert.equal(hot.grains().length, n, 'no temperature drives the noise density (Req 33.4)');
  assert.ok(Math.abs(n - BED_RATE * NOISE_HEAT) <= 1, `${n} grains in 1 s`);
  warm.audio.setNoise(0);
  warm.run(60, 300);
  assert.equal(warm.grains().length, n, 'lowered to 0: no new grain');
});
