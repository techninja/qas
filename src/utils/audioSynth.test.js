/**
 * The audioSynth facade (task 17.1) with a fake global AudioContext: audio is
 * off by default, `playQuantumSound` never creates a context (even with audio
 * flagged on before the gesture), the Toolbar toggle's `initAudioIfNeeded`
 * creates exactly one, the legacy sounds then play through the engine's
 * events submix, each new Snapshot on the snapshot tick is sounded while
 * audio is on (task 17.2), the toggle's off disables the engine and then
 * suspends the context (task 17.5), and each enable's first Snapshot is
 * silent (task 26.5).
 *
 * **Validates: Requirements 17.4, 23.1, 23.6, 33.25**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import SimState from '#store/SimState.js';
import { notifySnapshot } from '#sim/snapshotTick.js';
import {
  audioEngine,
  audioMixer,
  initAudioIfNeeded,
  legacyTone,
  playQuantumSound,
  snapshotAudio,
  stopAudio,
} from './audioSynth.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

const made = /** @type {ReturnType<typeof fakeAudioContext>[]} */ ([]);
/** A global AudioContext constructor that records each context it makes. */
class FakeAudioContext {
  constructor() {
    const ctx = fakeAudioContext();
    made.push(ctx);
    return /** @type {any} */ (ctx);
  }
}
/** @type {any} */ (globalThis).AudioContext = FakeAudioContext;
console.warn = () => {}; // uiPersist warns that node has no local storage

test('audio is off by default and a sound while off creates nothing', () => {
  assert.equal(SimState.audioEnabled, false);
  assert.equal(SimState.audioCtx, null);
  playQuantumSound('bond', 300);
  assert.equal(made.length, 0);
});

test('no AudioContext exists before the enable gesture, even with audio flagged on', () => {
  SimState.audioEnabled = true;
  playQuantumSound('break', 300);
  playQuantumSound('tunnel');
  assert.deepEqual([made.length, audioEngine().enabled, audioEngine().context], [0, false, null]);
  assert.equal(snapshotAudio(), null, 'no Snapshot reader before the gesture');
});

test('the toggle gesture creates one context; legacy sounds then play on the formed channel', () => {
  initAudioIfNeeded();
  initAudioIfNeeded();
  assert.equal(made.length, 1);
  assert.equal(SimState.audioCtx, made[0]);
  playQuantumSound('bond', 300);
  const [osc] = nodesOf(made[0], 'oscillator');
  assert.equal(osc.outputs[0].outputs[0], audioEngine().bus.channel.formed);
  SimState.audioEnabled = false;
  playQuantumSound('bond', 300);
  assert.equal(nodesOf(made[0], 'oscillator').length, 1, 'silent once toggled off');
});

test('after the gesture each Snapshot is sounded while audio is on, and forgotten while off', () => {
  const ctx = made[0];
  const before = nodesOf(ctx, 'oscillator').length;
  SimState.audioEnabled = true;
  notifySnapshot(fakeSnapshot({ atoms: [{ id: 1 }] }));
  const [note, ...rest] = nodesOf(ctx, 'oscillator').slice(before);
  assert.equal(rest.length, 0, 'one atom, no events: only its Element_Chord pad note');
  const duck = note.outputs[0].outputs[0].outputs[0]; // note gain → pad low-pass → duck
  assert.equal(duck.outputs[0], audioEngine().bus.channel.pad);
  SimState.audioEnabled = false;
  notifySnapshot(fakeSnapshot({ frame: 2, atoms: [{ id: 1 }] }));
  assert.equal(note.stops.length, 1, 'toggled off: the pad note fades and stops');
  notifySnapshot();
  assert.equal(nodesOf(ctx, 'oscillator').length, before + 1, 'nothing new while off');
});

test('toggled off, the engine is disabled and faded, then the context suspends; on resumes it', async () => {
  const ctx = made[0];
  const e = audioEngine();
  SimState.audioEnabled = initAudioIfNeeded();
  assert.deepEqual(
    [SimState.audioEnabled, e.enabled, audioMixer().state().mute],
    [true, true, false],
  );
  playQuantumSound('bond', 300);
  const voice = nodesOf(ctx, 'oscillator').at(-1);
  SimState.audioEnabled = false;
  const suspended = stopAudio();
  assert.deepEqual([e.enabled, lastTarget(e.bus.master.gain)], [false, 0], 'disabled, master to 0');
  assert.equal(voice.stops.length, 2, 'the sounding voice fades');
  assert.equal(ctx.suspends, 0, 'not before the fade');
  await suspended;
  assert.deepEqual([ctx.suspends, ctx.state], [1, 'suspended']);
  SimState.audioEnabled = initAudioIfNeeded();
  assert.deepEqual([e.enabled, ctx.state, ctx.resumes, made.length], [true, 'running', 1, 1]);
  const left = stopAudio();
  SimState.audioEnabled = initAudioIfNeeded(); // on again before the fade ends
  await left;
  assert.deepEqual([ctx.suspends, ctx.state], [1, 'running'], 'not suspended while on');
  SimState.audioEnabled = false;
  await stopAudio();
});

test('each enable starts the reader afresh: its first Snapshot sounds no bond note (task 26.5)', async () => {
  const events = audioEngine().bus.submix.events;
  const feeds = (/** @type {any} */ n) => n === events || (n.outputs ?? []).some(feeds);
  const notes = () => nodesOf(made[0], 'oscillator').filter(feeds).length;
  const atoms = [{ id: 1 }, { id: 2, x: 1 }];
  const snap = (/** @type {number} */ frame, /** @type {number} */ kind) =>
    fakeSnapshot({ frame, atoms, bonds: [[1, 2]], events: [[1, 2, kind]] });
  SimState.audioEnabled = initAudioIfNeeded();
  const before = notes();
  notifySnapshot(snap(50, 1));
  assert.equal(notes(), before, 'the first Snapshot after the enable');
  notifySnapshot(snap(51, -1));
  assert.equal(notes(), before + 1, 'the next one sounds its bond event');
  SimState.audioEnabled = false;
  await stopAudio();
});

test('the legacy tones keep their shapes: bond rises with energy, break falls, tunnel chirps up', () => {
  const lo = legacyTone('bond', 100);
  const hi = legacyTone('bond', 600);
  assert.ok(hi.freq > lo.freq && lo.glide > 1);
  assert.ok(legacyTone('break', 300).glide < 1);
  assert.ok(legacyTone('tunnel', 300).glide > 1);
  for (const t of /** @type {const} */ (['bond', 'break', 'tunnel'])) {
    assert.ok(legacyTone(t, 300).peak <= 0.12, `${t} stays subtle`);
  }
});
