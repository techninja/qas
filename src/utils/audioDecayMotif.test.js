/**
 * The Decay_Motifs (subatomic-expansion task 13.13; design Components 21,
 * 22, D23) over the fake AudioContext: one case per kernel decay mode code.
 * Each Decay_Event of an atom, with the Snapshot that shows the atom's
 * (Z, N) change by the mode's (ΔZ, ΔN), sounds one gesture on the radiation
 * channel: the mode's motif as the onset, then the glide with the table's
 * ending (a Lift for β⁻, a Settle for the rest that lower Z), or the
 * Isotope_Grace_Notes of the emitted neutrons; an IT, which changes nothing,
 * sounds its two strikes at once.
 *
 * **Validates: Requirements 38.1, 38.2, 38.3, 38.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioEngine } from './audioEngine.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';
import { MIN_RELEASE, STEAL_FADE } from './audioTone.js';
import { DECAY_MODES } from '#sim/simCoreDecayCmds.js';
import { IT_MODE, MAX_ONSETS, MOTIFS, ONSET, motifOf, onsetsOf } from './audioDecayMotif.js';
import { GESTURE, GLIDE_PEAK, GRACE_PEAK, transmuteNote } from './audioTransmute.js';
import { createTransmuteAudio } from './audioTransmuteAudio.js';
import { compSnapshot, decayRow, delivery } from './audioTransmuteKit.js';

/** (ΔZ, ΔN) of each mode code (`decay_modes::Mode::delta`). */
const DELTA = [[-2, -2], [1, -1], [-1, 1], [-1, 1], [0, 0], [0, -1], [0, -2], [0, -3], [0, -4], [-1, 0], [-2, 0], [-3, 0], [-1, -1], [-1, -2], [-2, -1], [-3, -2]]; // prettier-ignore
/** Each code's onset, its count, the gesture kind and its ending. */
const WANT = [
  ...[['heavy', 1, 'glide', 'settle'], ['flickUp', 1, 'glide', 'lift'], ['flickDown', 1, 'glide', 'settle']], // prettier-ignore
  ...[
    ['swell', 1, 'glide', 'settle'],
    ['strike', 2, 'strikes', null],
  ],
  ...[1, 2, 3, 4].map((k) => ['grace', k, 'grace', null]),
  ...[1, 2, 3].map((k) => ['flickDown', k, 'glide', 'settle']),
  ...[0, 0, 0, 0].map(() => ['heavy', 1, 'glide', 'settle']),
];

/** Whether node `n` feeds node `to`. @param {any} n @param {any} to @returns {boolean} */
const feeds = (n, to) => n === to || (n.outputs ?? []).some((/** @type {any} */ o) => feeds(o, to));
/** Whether every path from `n` ends at `to` or at an AudioParam (a bell's modulator). @param {any} n @param {any} to @returns {boolean} */
const lands = (n, to) =>
  n === to || Array.isArray(n.calls) || (n.outputs?.length > 0 && n.outputs.every((/** @type {any} */ o) => lands(o, to))); // prettier-ignore

test('the motif table: every kernel mode code has its onset, and the onsets chain up to three events', () => {
  assert.equal(DECAY_MODES.length, 16);
  assert.deepEqual(Object.keys(MOTIFS), [...DECAY_MODES]);
  assert.deepEqual([motifOf(16), motifOf(-1), IT_MODE, MAX_ONSETS], [null, null, 4, 3]);
  const modes = (/** @type {number[]} */ ...m) => m.map((mode) => ({ mode }));
  assert.deepEqual(onsetsOf(modes(1, 5)), ['flickUp', 'grace'], 'a β-delayed neutron');
  assert.deepEqual(
    onsetsOf(modes(0, 0, 0, 0)),
    ['heavy', 'heavy', 'heavy'],
    'at most three events',
  );
  assert.deepEqual(onsetsOf(modes(99)), []);
});

for (const [code, name] of DECAY_MODES.entries()) {
  test(`mode ${code} (${name}): its motif is the onset of the atom's gesture, in one voice`, () => {
    const ctx = /** @type {any} */ (fakeAudioContext());
    const engine = createAudioEngine({ createContext: () => ctx, softStart: 0 });
    engine.enable();
    const audio = createTransmuteAudio(engine);
    const [z0, n0, [dz, dn]] = [50, 70, DELTA[code]];
    const [onset, count, kind, ending] = WANT[code];
    const m = motifOf(code);
    assert.deepEqual([m?.onset, m?.count, m?.then], [onset, count, ending]);
    assert.deepEqual(audio.snapshot(compSnapshot([[7, z0, n0]], 9), 1), []);
    const row = decayRow({ frame: 10, slot: 7, z0, n0, z1: z0 + dz, n1: n0 + dn, mode: code });
    const atOnce = /** @type {any[]} */ (audio.deliver(delivery([row]), 1.01));
    const later = /** @type {any[]} */ (audio.snapshot(compSnapshot([[7, z0 + dz, n0 + dn]]), 1.02)); // prettier-ignore
    assert.equal(atOnce.length + later.length, 1, 'one gesture');
    assert.equal((code === IT_MODE ? atOnce : later).length, 1, 'an IT at once, the rest with their change'); // prettier-ignore
    const { plan, voice } = [...atOnce, ...later][0];
    assert.deepEqual(
      [plan.kind, plan.ending, plan.onsets],
      [kind, ending, Array(count).fill(onset)],
    );
    assert.deepEqual(
      [plan.from, plan.to],
      [transmuteNote(z0, n0), transmuteNote(z0 + dz, n0 + dn)],
    );
    assert.equal(plan.peak, kind === 'glide' ? GLIDE_PEAK : GRACE_PEAK);
    if (kind === 'glide') {
      const g = plan.glide;
      assert.equal(g.glide, Math.abs(dz) >= 2 ? GESTURE.glide2 : GESTURE.glide1);
      assert.equal(g.hold, onset === 'swell' ? ONSET.swell.rise : GESTURE.hold);
      assert.deepEqual(g.lp, GESTURE[/** @type {'lift' | 'settle'} */ (ending)].lp);
    }
    if (kind === 'grace') assert.equal(plan.notes.length, count + 1, 'a grace per neutron, then the note'); // prettier-ignore
    if (kind === 'strikes') assert.deepEqual(plan.notes.map((/** @type {any} */ n) => n.at), [0, ONSET.strike.gap]); // prettier-ignore
    const [oscs, channel] = [nodesOf(ctx, 'oscillator'), engine.bus.channel.radiation];
    assert.ok(
      oscs.some((o) => feeds(o, channel)),
      'a source on the radiation channel',
    );
    assert.ok(
      oscs.every((o) => lands(o, channel)),
      'and nowhere else',
    );
    assert.ok(
      oscs.every((o) => o.started >= 1.01),
      'nothing before the event',
    );
    assert.deepEqual(
      [audio.state().sounding, audio.stats().gestures, audio.pending()],
      [1, 1, false],
    );
    voice.fade(1.05);
    const last = 1.05 + STEAL_FADE + MIN_RELEASE + 1e-9;
    assert.ok(
      oscs.every((o) => o.stops.at(-1) <= last),
      'one voice: one fade stops every part',
    );
  });
}
