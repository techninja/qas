/**
 * Soft_Start (task 26.5) over the fake AudioContext: every enable fades the
 * Master_Bus output in from silence over SOFT_START_S on its own stage after
 * the ceiling, a re-enable fades in again and a quick off/on resumes from the
 * current level, and a level change during the fade glides the master and
 * leaves the fade alone. The first Snapshot after an enable, a scene load or
 * a reset sounds no note, click, strum or cue, and the cue waits out the
 * window. (Off and unmuted on every load: audioMixer.test.js.)
 *
 * **Validates: Requirements 33.24, 33.25**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioEngine } from './audioEngine.js';
import { GAIN_SMOOTH } from './audioBus.js';
import { createSnapshotAudio } from './audioSnapshot.js';
import { SOFT_START_S, fadeCurve } from './audioSoftStart.js';
import { fakeAudioContext, lastTarget, nodesOf, paramAt } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';
import { DEFAULT_LEVELS } from './audioMixerKit.js';

/** An engine with the default Soft_Start over a fake context, and its Snapshot reader. */
function rig() {
  const ctx = fakeAudioContext();
  const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx) });
  return { ctx, engine, audio: createSnapshotAudio(engine) };
}
const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
/** The fade stage's level at `t` on its newest schedule (the calls after its last cancel). */
function fadeAt(/** @type {any} */ engine, /** @type {number} */ t) {
  const { calls } = engine.bus.fade.gain;
  const from = Math.max(
    0,
    calls.findLastIndex((/** @type {any[]} */ c) => c[0] === 'cancel'),
  );
  return paramAt({ value: 0, calls: calls.slice(from) }, t);
}
/** 400 H atoms in one grid cell, and a frame of 200 formed bonds among them (a burst). */
const atoms = Array.from({ length: 400 }, (_, i) => ({ id: i + 1, x: i }));
const formed = Array.from({ length: 200 }, (_, i) => [2 * i + 1, 2 * i + 2, 1]);
const burst = (/** @type {object} */ spec) => fakeSnapshot({ atoms, events: formed, ...spec });
/** Whether `node` feeds `dest` through any chain of nodes. */
const feeds = (/** @type {any} */ node, /** @type {any} */ dest) =>
  node === dest || (node.outputs ?? []).some((/** @type {any} */ o) => feeds(o, dest));
/** Sources that reach the events or collisions submix: notes, clicks, strums, the cue. */
const eventVoices = (/** @type {any} */ ctx, /** @type {any} */ engine) =>
  [...nodesOf(ctx, 'oscillator'), ...nodesOf(ctx, 'buffersource')].filter(
    (n) => feeds(n, engine.bus.submix.events) || feeds(n, engine.bus.submix.collisions),
  ).length;

test('enable fades the output in from silence to full over SOFT_START_S, after the ceiling', () => {
  const { ctx, engine } = rig();
  ctx.currentTime = 2;
  engine.enable();
  const { ceiling, fade, master } = engine.bus;
  assert.deepEqual([ceiling.outputs, fade.outputs[0]], [[fade], ctx.destination]);
  assert.equal(lastTarget(master.gain), DEFAULT_LEVELS.master, 'the master glides to its target');
  const ts = Array.from({ length: 81 }, (_, i) => 2 + (i / 60) * SOFT_START_S);
  const levels = ts.map((t) => fadeAt(engine, t));
  assert.deepEqual([levels[0], fadeAt(engine, 2 + SOFT_START_S)], [0, 1], 'from 0 to full');
  near(fadeAt(engine, 2 + SOFT_START_S / 2), 0.25, 1e-12);
  assert.ok(fadeAt(engine, 2 + 0.93 * SOFT_START_S) < 0.9, 'not full before the window ends');
  levels.forEach((v, i) => {
    assert.ok(i === 0 || v >= levels[i - 1], `non-decreasing at ${ts[i]}`);
    assert.ok(v >= 0 && v <= 1, 'within [0, 1]: the ceiling still bounds the peak');
    near(v, fadeCurve(Math.min(1, (ts[i] - 2) / SOFT_START_S)), 0.002);
  });
});

test('a re-enable fades in again, and a quick off/on resumes from the current level', () => {
  const { ctx, engine } = rig();
  engine.enable();
  const g = engine.bus.fade.gain;
  ctx.currentTime = 3;
  engine.disable();
  assert.deepEqual(g.calls.at(-1), ['target', 0, 3, GAIN_SMOOTH], 'off: the fade glides to 0');
  ctx.currentTime = 4;
  engine.enable();
  near(fadeAt(engine, 4), 0, 1e-12);
  near(fadeAt(engine, 4 + SOFT_START_S / 2), 0.25, 1e-12);
  assert.equal(fadeAt(engine, 4 + SOFT_START_S), 1, 'faded in again over the window');
  const quick = rig();
  quick.engine.enable();
  quick.ctx.currentTime = SOFT_START_S / 2; // the fade is at 0.25
  quick.engine.disable();
  quick.ctx.currentTime += 0.01;
  quick.engine.enable();
  const [, from, at] = quick.engine.bus.fade.gain.calls.filter((c) => c[0] === 'set').at(-1);
  near(from, 0.25 * Math.exp(-0.01 / GAIN_SMOOTH));
  assert.equal(at, quick.ctx.currentTime, 'from where the off glide had reached: no jump');
  const end = at + SOFT_START_S * (1 - Math.sqrt(from));
  assert.ok(fadeAt(quick.engine, at + 0.1) < 0.25, 'not straight back to full');
  assert.equal(fadeAt(quick.engine, end), 1, 'along the rest of the curve');
});

test('a level change during the fade glides the master and leaves the fade alone', () => {
  const { ctx, engine } = rig();
  engine.enable();
  const [fade, master] = [engine.bus.fade.gain, engine.bus.master.gain];
  const planned = fade.calls.length;
  ctx.currentTime = 0.5;
  engine.setLevel('master', 0.3);
  engine.couple(0.5);
  assert.equal(fade.calls.length, planned, 'the fade-in runs on unchanged');
  assert.deepEqual(master.calls.at(-1), ['target', 0.15, 0.5, GAIN_SMOOTH]);
  assert.ok(
    master.calls.every((c) => c[0] === 'target'),
    'the master only glides, so the output (master × fade) never steps',
  );
});

test('the first Snapshot after an enable, a scene load or a reset plays no note, click, strum or cue', () => {
  const { ctx, engine, audio } = rig();
  engine.enable();
  const silent = (/** @type {any} */ got, /** @type {string} */ what) => {
    assert.deepEqual([got.plays.length, got.played, got.cued], [0, 0, false], what);
    assert.equal(eventVoices(ctx, engine), 0, `${what}: no event voice`);
  };
  silent(audio.frame(burst({ frame: 7 })), 'the first Snapshot after the enable');
  ctx.currentTime = 2;
  const control = audio.frame(burst({ frame: 8 }));
  assert.ok(control.played > 0 && control.cued, 'the next one sounds, and cues past the window');
  const before = eventVoices(ctx, engine);
  ctx.currentTime = 6;
  const load = audio.frame(burst({ epoch: 2, frame: 0 }));
  assert.deepEqual([load.played, load.cued, eventVoices(ctx, engine)], [0, false, before], 'load');
  ctx.currentTime = 9;
  audio.reset();
  const reset = audio.frame(burst({ epoch: 2, frame: 30 }));
  assert.deepEqual([reset.played, reset.cued, eventVoices(ctx, engine)], [0, false, before]);
});

test('the reaction cue waits out the Soft_Start window after a fresh start', () => {
  const { ctx, engine, audio } = rig();
  engine.enable();
  audio.frame(fakeSnapshot({ frame: 1, atoms }));
  ctx.currentTime = 1 / 60;
  const inside = audio.frame(burst({ frame: 2 }));
  assert.deepEqual([inside.played > 0, inside.cued], [true, false], 'events play, the cue waits');
  ctx.currentTime = SOFT_START_S;
  assert.equal(audio.frame(burst({ frame: 3 })).cued, true, 'the gate opens with the window');
});
