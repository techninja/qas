/**
 * The Audio_Mixer model (task 17.5) over the fake AudioContext: nothing in
 * the mixer enables audio, the faders set the engine levels, the mute
 * silences the master for the session only, the scale and key reach
 * `quantise`, and the Temperature_Coupling toggle reaches the engine.
 *
 * **Validates: Requirements 17.4, 23.1, 23.5, 23.12, 23.19**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInScale } from './audioScale.js';
import { lastTarget, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';
import { mixerRig } from './audioMixerKit.js';

const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('nothing in the mixer enables audio; after the gesture each fader sets its engine level', () => {
  const { made, engine, mixer, gesture } = mixerRig();
  mixer.set({ master: 0.2, preset: true, mute: true, scale: 'minor', tempCoupling: false });
  mixer.set({ preset: false, mute: false });
  assert.deepEqual([engine.enabled, engine.context, made.length], [false, null, 0]);
  gesture();
  const { master, submix } = engine.bus;
  mixer.set({ collisions: 0.25 });
  mixer.set({ events: 0.4, ambience: 3 });
  // The master set with Calm came back when Calm went off; the ambience is clamped.
  assert.deepEqual(engine.levels(), { master: 0.2, ambience: 1, events: 0.4, collisions: 0.25 });
  assert.deepEqual(
    [submix.ambience, submix.events, submix.collisions].map((n) => lastTarget(n.gain)),
    [1, 0.4, 0.25],
    'each fader drives its own submix (collisions apart from events)',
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
  const ev = engine.bus.submix.events; // through the envelope gain, and a panner when placed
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
