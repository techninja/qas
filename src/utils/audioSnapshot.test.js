/**
 * Snapshot → sound per frame (task 17.2) over the fake AudioContext: silent
 * until the enable gesture, bond notes on the chosen scale into the events
 * submix, a dense burst as one tonal strum within the Voice_Budget (task
 * 26.3), the rate-limited reaction cue, and the Element_Chord pad on the
 * ambience submix with the per-species voices folded in (task 26.2).
 *
 * **Validates: Requirements 23.2, 23.3, 23.6, 23.8, 23.11, 23.12, 23.18, 33.3, 33.8, 33.30**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioEngine } from './audioEngine.js';
import { createSnapshotAudio } from './audioSnapshot.js';
import { isInScale } from './audioScale.js';
import { CHORD_HOLD } from './audioChordBed.js';
import { elementNote } from './audioElement.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

/** An engine and its Snapshot reader over a fake context, with no Soft_Start window (audioSoftStart.test.js). */
function rig(opts = {}) {
  const ctx = fakeAudioContext();
  const createContext = () => /** @type {any} */ (ctx);
  const engine = createAudioEngine({ createContext, softStart: 0 });
  const audio = createSnapshotAudio(engine, opts);
  return { ctx, engine, audio };
}
const H = { el: 0, mass: 1.008 };
const D = { el: 0, mass: 2.014 };
/** `n` H atoms in a row 1 pm apart (one grid cell), and formed-bond records between neighbours. */
const crowd = (/** @type {number} */ n) =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, x: i, ...H }));
const formedPairs = (/** @type {number} */ n) =>
  Array.from({ length: n }, (_, i) => [2 * i + 1, 2 * i + 2, 1]);
/** Event oscillators feed the events submix through their envelope gain. */
const into = (/** @type {any} */ ctx, /** @type {string} */ kind, /** @type {any} */ dest) =>
  nodesOf(ctx, kind).filter(
    (n) => n.outputs[0]?.outputs[0] === dest || n.outputs[0]?.outputs[0]?.outputs[0] === dest,
  );
/** Whether `node` feeds `dest` through any chain of nodes. */
const feeds = (/** @type {any} */ node, /** @type {any} */ dest) =>
  node === dest || (node.outputs ?? []).some((/** @type {any} */ o) => feeds(o, dest));
/** The Element_Chord pad's note oscillators: those that reach the ambience submix. */
const padNotes = (/** @type {any} */ ctx, /** @type {any} */ engine) =>
  nodesOf(ctx, 'oscillator').filter((o) => feeds(o, engine.bus.submix.ambience));

test('silent and context-free until the engine is enabled', () => {
  const { ctx, engine, audio } = rig();
  assert.equal(audio.frame(fakeSnapshot({ atoms: crowd(2) })), null);
  assert.equal(engine.context, null);
  assert.equal(ctx.nodes.length, 0);
  engine.enable();
  assert.equal(audio.frame(undefined), null, 'a tick with no Snapshot does nothing');
});

test('a formed bond plays one note on the chosen scale; the Element_Chord pad sits on ambience', () => {
  const { ctx, engine, audio } = rig({ scale: 'dorian', key: 'D' });
  engine.enable();
  audio.frame(fakeSnapshot({ frame: 1, atoms: crowd(2) }));
  ctx.currentTime = 0.02;
  const got = audio.frame(
    fakeSnapshot({ frame: 2, atoms: crowd(2), bonds: [[1, 2]], events: [[1, 2, 1]] }),
  );
  assert.deepEqual([got.played, got.plays[0].kind, got.cued], [1, 'note', false]);
  const [note] = into(ctx, 'oscillator', engine.bus.submix.events);
  assert.ok(isInScale(note.frequency.calls[0][1], 'dorian', 'D'));
  const pad = padNotes(ctx, engine);
  assert.equal(pad.length, 1, 'one pad note (H)');
  assert.equal(pad[0].frequency.calls[0][1], elementNote('H', 1.008, 'dorian', 'D'));
  const amp = pad[0].outputs[0];
  assert.ok(lastTarget(amp.gain) === 0, 'it fades unless a new Snapshot re-arms it');
  assert.equal(amp.gain.calls.at(-1)[2], 0.02 + CHORD_HOLD);
});

test('a dense burst in one region is one tonal strum, no noise, that its cell joins while it sounds', () => {
  const { ctx, engine, audio } = rig();
  engine.enable();
  const atoms = crowd(400);
  audio.frame(fakeSnapshot({ frame: 1, atoms }));
  const burst = (/** @type {number} */ frame) =>
    fakeSnapshot({ frame, atoms, events: formedPairs(200) });
  ctx.currentTime = 1 / 60;
  const got = audio.frame(burst(2));
  assert.deepEqual([got.plays.length, got.plays[0].kind, got.bins[0].count], [1, 'strum', 200]);
  assert.equal(nodesOf(ctx, 'buffersource').length, 0, 'no noise source');
  const tones = into(ctx, 'oscillator', engine.bus.submix.events).map(
    (o) => o.frequency.calls[0][1],
  );
  assert.equal(tones.length, 5 + 2, 'a five-note strum, then the cue swell');
  const octaves = tones.slice(0, 5).map((f) => Math.log2(f / elementNote('H')));
  assert.ok(
    octaves.every((o) => Math.abs(o - Math.round(o)) < 1e-9),
    "octaves of H's note",
  );
  assert.equal(got.cued, true, '200 formed bonds are an exothermic burst');
  ctx.currentTime = 2 / 60;
  const again = audio.frame(burst(3));
  assert.deepEqual([again.played, again.bins[0].mode], [0, 'joined'], 'the strum still sounds');
  ctx.currentTime = 0.5;
  const later = audio.frame(burst(4));
  assert.deepEqual([later.played, later.cued], [1, false], 'a new strum; the cue is rate-limited');
  assert.ok(engine.pool.count() <= engine.pool.budget);
});

test('the pad sounds an element at its most populous isotope, D under H; reset fades it', () => {
  const sound = (/** @type {any[]} */ isotopes) => {
    const r = rig();
    r.engine.enable();
    r.audio.frame(fakeSnapshot({ atoms: isotopes.map((a, i) => ({ id: i + 1, ...a })) }));
    return { ...r, notes: padNotes(r.ctx, r.engine) };
  };
  const heavy = sound([H, D, D]);
  const light = sound([H, H, D]);
  assert.deepEqual([heavy.notes.length, light.notes.length], [1, 1], 'one note per element');
  const [d, h] = [heavy.notes[0], light.notes[0]].map((o) => o.frequency.calls[0][1]);
  assert.ok(d < h, 'mostly D sounds lower than mostly H');
  assert.equal(heavy.notes[0].stops.length, 0);
  heavy.ctx.currentTime = 0.1;
  heavy.audio.reset();
  assert.equal(heavy.notes[0].stops.length, 1, 'stopped after a fade');
});

test('setConsonance changes the scale and key and ignores unknown names', () => {
  const { audio } = rig();
  assert.deepEqual([audio.scale, audio.key], ['pentatonic', 'C']);
  audio.setConsonance('minor', 'F#');
  audio.setConsonance('bogus', 'H');
  assert.deepEqual([audio.scale, audio.key], ['minor', 'F#']);
});
