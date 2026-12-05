/**
 * Snapshot → sound per frame (task 17.2) over the fake AudioContext: silent
 * until the enable gesture, bond notes on the chosen scale into the events
 * submix, a dense burst as one noise grain within the Voice_Budget, the
 * rate-limited reaction cue, and the subtle per-species voices.
 *
 * **Validates: Requirements 23.2, 23.3, 23.6, 23.8, 23.9, 23.11, 23.12, 23.18**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioEngine } from './audioEngine.js';
import { createSnapshotAudio } from './audioSnapshot.js';
import { isInScale } from './audioScale.js';
import { SPECIES_HOLD } from './audioSpecies.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';
import { fakeSnapshot } from './audioSnapKit.js';

/** An enabled engine and its Snapshot reader over a fake context. */
function rig(opts = {}) {
  const ctx = fakeAudioContext();
  const engine = createAudioEngine({ createContext: () => /** @type {any} */ (ctx) });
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

test('silent and context-free until the engine is enabled', () => {
  const { ctx, engine, audio } = rig();
  assert.equal(audio.frame(fakeSnapshot({ atoms: crowd(2) })), null);
  assert.equal(engine.context, null);
  assert.equal(ctx.nodes.length, 0);
  engine.enable();
  assert.equal(audio.frame(undefined), null, 'a tick with no Snapshot does nothing');
});

test('a formed bond plays one note on the chosen scale; the species voices sit on ambience', () => {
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
  const species = into(ctx, 'oscillator', engine.bus.submix.ambience);
  assert.equal(species.length, 1, 'one species (H) voice');
  assert.ok(
    lastTarget(species[0].outputs[0].gain) === 0,
    'it fades unless a new Snapshot re-arms it',
  );
  assert.equal(species[0].outputs[0].gain.calls.at(-1)[2], 0.02 + SPECIES_HOLD);
});

test('a dense burst in one region is one noise grain, retriggered only as it releases', () => {
  const { ctx, engine, audio } = rig();
  engine.enable();
  const atoms = crowd(400);
  audio.frame(fakeSnapshot({ frame: 1, atoms }));
  const burst = (/** @type {number} */ frame) =>
    fakeSnapshot({ frame, atoms, events: formedPairs(200) });
  ctx.currentTime = 1 / 60;
  const got = audio.frame(burst(2));
  assert.deepEqual([got.plays.length, got.plays[0].kind, got.bins[0].count], [1, 'texture', 200]);
  assert.equal(into(ctx, 'buffersource', engine.bus.submix.events).length, 1);
  assert.equal(into(ctx, 'oscillator', engine.bus.submix.events).length, 2, 'only the cue swell');
  assert.equal(got.cued, true, '200 formed bonds are an exothermic burst');
  ctx.currentTime = 2 / 60;
  assert.equal(audio.frame(burst(3)).played, 0, 'the grain is still sounding');
  ctx.currentTime = 0.5;
  const later = audio.frame(burst(4));
  assert.deepEqual([later.played, later.cued], [1, false], 'a new grain; the cue is rate-limited');
  assert.ok(engine.pool.count() <= engine.pool.budget);
});

test('two isotopes get two species voices, the heavier lower; reset fades them', () => {
  const { ctx, engine, audio } = rig();
  engine.enable();
  audio.frame(
    fakeSnapshot({
      atoms: [
        { id: 1, ...H },
        { id: 2, ...D },
        { id: 3, ...D },
      ],
    }),
  );
  const [d, h] = into(ctx, 'oscillator', engine.bus.submix.ambience);
  assert.ok(
    d.frequency.calls[0][1] < h.frequency.calls[0][1],
    'D (2 atoms, listed first) is lower',
  );
  assert.ok(lastTarget(d.outputs[0].gain) === 0 && d.stops.length === 0);
  ctx.currentTime = 0.1;
  audio.reset();
  assert.ok(d.stops.length === 1 && h.stops.length === 1, 'both stopped after a fade');
});

test('setConsonance changes the scale and key and ignores unknown names', () => {
  const { audio } = rig();
  assert.deepEqual([audio.scale, audio.key], ['pentatonic', 'C']);
  audio.setConsonance('minor', 'F#');
  audio.setConsonance('bogus', 'H');
  assert.deepEqual([audio.scale, audio.key], ['minor', 'F#']);
});
