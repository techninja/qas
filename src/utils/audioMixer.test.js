/**
 * The Audio_Mixer model (task 17.5) over the fake AudioContext: nothing in
 * the mixer enables audio, the master and channel faders set the engine
 * levels (task 26.6), the mute silences the master for the session only,
 * the scale and key reach `quantise`, the Temperature_Coupling toggle
 * reaches the engine, and audio is off and unmuted on every load with no
 * mute stored (task 26.5). The channel mutes and Reset mix:
 * audioMixerChannels.test.js.
 *
 * **Validates: Requirements 17.4, 23.1, 23.5, 23.12, 23.19, 33.22, 33.23, 33.32, 33.38**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { CHANNEL_NAMES } from './audioChannels.js';
import { isInScale } from './audioScale.js';
import { lastTarget, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';
import { DEFAULT_LEVELS, memoryStorage, mixerRig } from './audioMixerKit.js';

const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('nothing in the mixer enables audio; after the gesture each fader sets its engine level', () => {
  const { made, engine, mixer, gesture } = mixerRig();
  mixer.set({ master: 0.2, preset: true, mute: true, scale: 'minor', tempCoupling: false });
  mixer.set({ preset: false, mute: false });
  assert.deepEqual([engine.enabled, engine.context, made.length], [false, null, 0]);
  gesture();
  const { master, channel } = engine.bus;
  mixer.set({ clicks: 0.25 });
  mixer.set({ formed: 0.4, pad: 3, strum: 1.3 });
  // The master set with Calm came back when Calm went off; the pad is clamped to its top.
  const levels = {
    ...DEFAULT_LEVELS,
    master: 0.2,
    pad: 0.5,
    formed: 0.4,
    strum: 1.3,
    clicks: 0.25,
  };
  assert.deepEqual(engine.levels(), levels);
  assert.deepEqual(
    CHANNEL_NAMES.map((n) => lastTarget(channel[n].gain)),
    CHANNEL_NAMES.map((n) => levels[n]),
    'each fader drives its own channel gain',
  );
  mixer.set({ master: 0.3 });
  assert.equal(lastTarget(master.gain), 0.3);
});

test('the master mute silences the master and is not stored', () => {
  const { engine, mixer, storage, gesture } = mixerRig();
  gesture();
  const g = engine.bus.master.gain;
  assert.deepEqual([mixer.set({ mute: true }).mute, lastTarget(g)], [true, 0]);
  assert.equal(storage.map.has('ui.audio'), false, 'a mute alone writes nothing');
  mixer.set({ master: 0.5 });
  assert.equal(lastTarget(g), 0, 'still muted after a fader move');
  assert.equal('mute' in JSON.parse(storage.map.get('ui.audio')), false);
  assert.deepEqual([mixer.set({ mute: false }).mute, lastTarget(g)], [false, 0.5]);
});

test('the scale and key choice reaches quantise: a bond note lands on the chosen scale', () => {
  const { made, engine, mixer, gesture } = mixerRig();
  mixer.set({ scale: 'dorian', key: 'D' }); // before the gesture: applied to the new reader
  const reader = gesture();
  assert.deepEqual([reader.scale, reader.key], ['dorian', 'D']);
  mixer.set({ scale: 'lydian', key: 'F#' });
  assert.deepEqual([reader.scale, reader.key], ['lydian', 'F#']);
  const atoms = [{ id: 1 }, { id: 2, x: 1 }];
  reader.frame(fakeSnapshot({ frame: 1, atoms }));
  made[0].currentTime = 0.02;
  reader.frame(fakeSnapshot({ frame: 2, atoms, bonds: [[1, 2]], events: [[1, 2, 1]] }));
  const ev = engine.bus.channel.formed; // through the envelope gain, and a panner when placed
  const notes = nodesOf(made[0], 'oscillator').filter(
    (o) => o.outputs[0]?.outputs[0] === ev || o.outputs[0]?.outputs[0]?.outputs[0] === ev,
  );
  assert.equal(notes.length, 1);
  assert.ok(isInScale(notes[0].frequency.calls[0][1], 'lydian', 'F#'));
});

test('the Temperature_Coupling toggle reaches the engine', () => {
  const { engine, mixer, gesture, master } = mixerRig();
  gesture();
  engine.couple(0.25);
  near(master(), 0.8 * 0.25);
  assert.equal(mixer.set({ tempCoupling: false }).tempCoupling, false);
  assert.equal(master(), 0.8, 'off: the master is its fader alone');
  mixer.set({ tempCoupling: true });
  near(master(), 0.8 * 0.25);
});

test('audio is off and unmuted on every load, and neither the enable nor the mute is stored', () => {
  assert.equal(SimState.audioEnabled, false, 'the master enable starts off');
  const storage = memoryStorage();
  const stale = { ...DEFAULT_LEVELS, master: 0.6, enabled: true, mute: true, mutes: { pad: true } };
  storage.setItem('ui.audio', JSON.stringify(stale));
  const page = mixerRig(storage);
  const off = (/** @type {any} */ r) => [r.engine.enabled, r.engine.muted, r.mixer.state().mute];
  assert.deepEqual(off(page), [false, false, false], 'off and unmuted despite the stale keys');
  assert.deepEqual(page.mixer.state().mutes, {}, 'no channel mute restored');
  assert.equal(page.engine.levels().master, 0.6, 'the faders are restored');
  page.gesture();
  page.mixer.set({ mute: true, master: 0.5, mutes: { clicks: true } });
  const stored = JSON.parse(storage.map.get('ui.audio'));
  assert.deepEqual(
    ['enabled', 'mute', 'muted', 'mutes'].filter((k) => k in stored),
    [],
  );
  const reload = mixerRig(storage);
  assert.deepEqual(off(reload), [false, false, false], 'the next load: off and unmuted again');
  assert.deepEqual([reload.made.length, reload.engine.levels().master], [0, 0.5]);
});
