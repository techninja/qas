/**
 * Per-source Mixer_Channels (task 26.6) over the fake AudioContext: each
 * channel's gain follows its fader, a mute takes it to 0 from the current
 * audio time (within the frame) and leaves the rest, neither builds a node,
 * the mutes are session state and never stored, and Reset mix restores every
 * default level (capped while Calm is on) and unmutes every channel.
 *
 * **Validates: Requirements 33.32, 33.35, 33.37, 33.38**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAIN_SMOOTH } from './audioBus.js';
import { CHANNEL_NAMES } from './audioChannels.js';
import { CALM_LEVELS, levelsOf } from './audioMixer.js';
import { LEVEL_NAMES } from './audioPrefs.js';
import { lastTarget } from './audioTestKit.js';
import { DEFAULT_LEVELS, mixerRig } from './audioMixerKit.js';

test('the engine: a channel mute takes its gain to 0 from now; a fader move re-levels it; no node built', () => {
  const { made, engine, gesture } = mixerRig();
  gesture();
  const nodes = made[0].nodes.length;
  made[0].currentTime = 2.5;
  const { pad, clicks } = engine.bus.channel;
  engine.setMute(true, 'pad');
  assert.deepEqual([lastTarget(pad.gain), lastTarget(clicks.gain)], [0, DEFAULT_LEVELS.clicks]);
  assert.equal(engine.muted, false, 'a channel mute leaves the master unmuted');
  engine.setLevel('clicks', 0.9);
  engine.setLevel('pad', 0.4);
  assert.deepEqual([lastTarget(pad.gain), lastTarget(clicks.gain)], [0, 0.9], 'still muted');
  engine.setMute(false, 'pad');
  const [op, value, at, tau] = pad.gain.calls.at(-1);
  assert.deepEqual([op, value, at, tau], ['target', 0.4, 2.5, GAIN_SMOOTH], 'glides from now');
  assert.equal(made[0].nodes.length, nodes, 'no graph rebuild');
});

test('the mixer: a channel mute is heard at once, leaves the rest, needs no node, and is not stored', () => {
  const { made, engine, mixer, storage, gesture } = mixerRig();
  gesture();
  const nodes = made[0].nodes.length;
  const { pad, formed } = engine.bus.channel;
  const on = mixer.set({ mutes: { pad: true, bogus: true } });
  assert.deepEqual([on.mutes, on.mute], [{ pad: true }, false]);
  assert.deepEqual([lastTarget(pad.gain), lastTarget(formed.gain)], [0, DEFAULT_LEVELS.formed]);
  mixer.set({ pad: 0.4 });
  assert.equal(lastTarget(pad.gain), 0, 'a fader move keeps the mute');
  const stored = JSON.parse(storage.map.get('ui.audio'));
  assert.deepEqual([stored.pad, 'mutes' in stored], [0.4, false]);
  assert.deepEqual(mixerRig(storage).mixer.state().mutes, {}, 'a reload: every channel unmuted');
  mixer.set({ mutes: { pad: false } });
  assert.equal(lastTarget(pad.gain), 0.4);
  assert.equal(made[0].nodes.length, nodes, 'no graph rebuild');
});

test('Reset mix restores every default level and unmutes the channels; the choices stay', () => {
  const { engine, mixer, gesture } = mixerRig();
  gesture();
  mixer.set({ master: 0.2, pad: 0.1, noise: 0.6, clicks: 1, scale: 'dorian', mute: true });
  mixer.set({ mutes: { formed: true, cue: true } });
  const after = mixer.reset();
  assert.deepEqual(engine.levels(), { ...DEFAULT_LEVELS });
  const unmuted = Object.fromEntries(CHANNEL_NAMES.map((n) => [n, false]));
  assert.deepEqual([after.mutes, after.mute, after.scale], [unmuted, true, 'dorian']);
  assert.equal(lastTarget(engine.bus.channel.formed.gain), DEFAULT_LEVELS.formed);
  assert.equal(lastTarget(engine.bus.channel.noise.gain), 0, 'the noise texture off again');
  mixer.set({ preset: true, formed: 0.1 });
  const calm = mixer.reset();
  const capped = (/** @type {string} */ k) => Math.min(DEFAULT_LEVELS[k], CALM_LEVELS[k]);
  assert.ok(
    LEVEL_NAMES.every((k) => calm[k] === capped(k)),
    'under Calm: the capped defaults',
  );
  const off = levelsOf(mixer.set({ preset: false }));
  assert.deepEqual(off, { ...DEFAULT_LEVELS }, 'Calm off: the defaults');
});
