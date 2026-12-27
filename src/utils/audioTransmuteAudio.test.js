/**
 * The transmutation sounds over the fake AudioContext (subatomic-expansion
 * task 13.13; design Component 22, D23): a Composition_API +p on ¹²⁷I is a
 * glide D3 → E3 ending in a Lift on G3, and +n an Isotope_Grace_Note from E3
 * into D3; a born and an erased atom play nothing; a Decay_Event and its
 * atom's change are one gesture in either arrival order, a late delivery is
 * absorbed, and a change that never shows leaves the motif alone; a burst of
 * 12 is three gestures and one strum (Z changes first, then the nearer the
 * focus), which takes the next arrivals for 0.3 s, never more than four at
 * once; placed and panned through `audioPan`; nothing while the engine is off.
 *
 * **Validates: Requirements 37.8, 38.1, 38.3, 38.5, 39.1, 39.2, 39.3, 39.4, 39.5, 39.6, 39.7**
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildView, lastView } from '#sim/renderView.js';
import { createAudioEngine } from './audioEngine.js';
import { fakeAudioContext, nodesOf } from './audioTestKit.js';
import { noteToFreq } from './audioScale.js';
import { CANVAS, resetScene } from './audioPanKit.js';
import { STRUM_PEAK } from './audioStrum.js';
import * as T from './audioTransmute.js';
import { GLIDE_TAUS, TAIL_TAU } from './audioTransmuteVoice.js';
import { STRUM_WINDOW, TRANSMUTE_VOICES, createTransmuteAudio } from './audioTransmuteAudio.js';
import { compSnapshot as snap, decayRow, delivery } from './audioTransmuteKit.js';

const [D3, E3, G3] = [50, 52, 55];
/** The Spot-free reader over an enabled (or off) engine on the fake context. */
function rig({ off = false, view = false } = {}) {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const engine = createAudioEngine({ createContext: () => ctx, softStart: 0 });
  if (!off) engine.enable();
  const audio = createTransmuteAudio(engine, view ? { view: lastView } : {});
  return { ctx, engine, audio, by: (/** @type {string} */ k) => nodesOf(ctx, k) };
}
/** The frequency calls of an oscillator, `[op, Hz, t, τ?]`. @param {any} o */
const calls = (o) => o.frequency.calls.filter((/** @type {any[]} */ c) => c[0] !== 'cancel');
/** β⁻ of atom `id` (³H → ³He) at `frame`. */
const beta = (/** @type {number} */ id, frame = 20) =>
  decayRow({ frame, slot: id, z0: 1, n0: 2, z1: 2, n1: 1, mode: 1 });
beforeEach(() => {
  resetScene();
  buildView(CANVAS);
});

test('a Composition_API +p on 127I glides D3 → E3 with a Lift on G3; +n is a grace from E3 into D3', () => {
  const r = rig();
  r.audio.snapshot(snap([[3, 53, 74]], 9), 1);
  assert.deepEqual(r.audio.snapshot(snap([[3, 54, 74]], 10), 1.01), [], 'it waits for a delivery of its frame'); // prettier-ignore
  assert.deepEqual([r.audio.pending(), r.audio.flush(1.03)], [true, []]);
  const [glide] = /** @type {any[]} */ (r.audio.flush(1.01 + T.CHANGE_HOLD_S));
  assert.deepEqual([glide.plan.kind, glide.plan.ending, glide.plan.from, glide.plan.to], ['glide', 'lift', D3, E3]); // prettier-ignore
  const [osc] = r.by('oscillator');
  const [t, g] = [1.01 + T.CHANGE_HOLD_S, glide.plan.glide];
  assert.equal(osc.type, 'triangle', 'I and Xe are p-block: one triangle, no crossfade');
  assert.deepEqual(calls(osc), [
    ['set', noteToFreq(D3), t],
    ['target', noteToFreq(E3), t + g.hold, g.glide / GLIDE_TAUS],
    ['target', noteToFreq(G3), t + g.hold + g.glide, TAIL_TAU],
  ]);
  assert.deepEqual([g.hold, g.glide, g.tail.dur, g.tail.level], [0.02, 0.12, 0.06, 0.5]);
  const amp = glide.voice.parts[0].amp;
  assert.ok(Math.max(...amp.gain.calls.map((/** @type {any[]} */ c) => c[1] ?? 0)) <= T.GLIDE_PEAK + 1e-12); // prettier-ignore
  const lp = r.by('biquad').find((b) => b.frequency.calls.some((/** @type {any[]} */ c) => c[0] === 'exp')); // prettier-ignore
  assert.deepEqual(
    lp.frequency.calls.at(-1).slice(0, 2),
    ['exp', 2400],
    'the low-pass opens to 2400 Hz',
  );
  assert.ok(glide.plan.end <= 0.3, 'at most 300 ms');
  r.audio.snapshot(snap([[3, 54, 75]], 11), 1.5);
  const [grace] = /** @type {any[]} */ (r.audio.deliver(delivery([], { frame: 11 }), 1.5));
  assert.deepEqual([grace.plan.kind, grace.plan.notes.map((/** @type {any} */ n) => [n.midi, n.at, n.dur])], ['grace', [[G3, 0, 0.04], [E3, 0.04, 0.12]]], 'a delivery of its frame releases it at once; ¹²⁸Xe → ¹²⁹Xe'); // prettier-ignore
  const s = rig();
  s.audio.snapshot(snap([[3, 53, 74]], 9), 2);
  s.audio.snapshot(snap([[3, 53, 75]], 10), 2);
  const [iso] = /** @type {any[]} */ (s.audio.flush(2.1));
  assert.deepEqual(iso.plan.notes.map((/** @type {any} */ n) => n.midi), [E3, D3], '¹²⁷I → ¹²⁸I: from E3 down into D3'); // prettier-ignore
  assert.equal(iso.plan.peak, T.GRACE_PEAK);
  const n = 1 / T.GRACE_PEAK;
  assert.deepEqual(s.by('gain').filter((x) => x.gain.calls.some((/** @type {any[]} */ c) => Math.abs(c[1] * n - 1) < 1e-9)).length, 2, '12 dB under a Bond_Note'); // prettier-ignore
  assert.deepEqual(
    [r.audio.stats().lifts, r.audio.stats().graces, s.audio.stats().graces],
    [1, 1, 1],
  );
});

test('a born and an erased atom play nothing; nor does a Snapshot without compositions', () => {
  const r = rig();
  r.audio.snapshot(snap([[1, 53, 74], [2, 53, 74]], 9), 1); // prettier-ignore
  r.audio.snapshot(snap([[2, 53, 74], [3, 54, 74]], 10), 1); // prettier-ignore
  assert.deepEqual(
    [r.audio.pending(), r.audio.flush(2), r.by('oscillator').length],
    [false, [], 0],
  );
  assert.deepEqual(T.transmutations(T.compositions({ ...snap([[1, 1, 0]]), comp: null }), T.compositions(snap([[1, 2, 0]]))), []); // prettier-ignore
});

test('a decay and its change are one gesture in either order; a late delivery is absorbed; an unshown change leaves the motif', () => {
  const r = rig();
  r.audio.snapshot(
    snap(
      [
        [5, 1, 2],
        [6, 1, 2],
      ],
      19,
    ),
    1,
  );
  const first = /** @type {any[]} */ (r.audio.deliver(delivery([beta(5)], { frame: 20 }), 1.0));
  const [one] = /** @type {any[]} */ (
    r.audio.snapshot(
      snap(
        [
          [5, 2, 1],
          [6, 1, 2],
        ],
        20,
      ),
      1.016,
    )
  );
  assert.deepEqual([first, one.plan.onsets, one.plan.ending], [[], ['flickUp'], 'lift'], 'delivery first'); // prettier-ignore
  assert.deepEqual(r.audio.snapshot(snap([[5, 2, 1], [6, 2, 1]], 21), 1.03), [], 'Snapshot first: it waits'); // prettier-ignore
  const [two] = /** @type {any[]} */ (
    r.audio.deliver(delivery([beta(6, 21)], { frame: 21 }), 1.04)
  );
  assert.deepEqual([two.plan.id, two.plan.onsets], [6, ['flickUp']]);
  r.audio.snapshot(
    snap(
      [
        [5, 2, 1],
        [6, 2, 1],
        [7, 1, 2],
      ],
      22,
    ),
    1.05,
  );
  r.audio.snapshot(
    snap(
      [
        [5, 2, 1],
        [6, 2, 1],
        [7, 2, 1],
      ],
      23,
    ),
    1.06,
  );
  assert.equal(/** @type {any[]} */ (r.audio.flush(1.2)).length, 1, 'no delivery: a plain glide');
  assert.deepEqual(r.audio.deliver(delivery([beta(7, 23)], { frame: 23 }), 1.25), [], 'its late decay is absorbed'); // prettier-ignore
  r.audio.deliver(delivery([decayRow({ frame: 24, slot: 6, z0: 2, n0: 1, z1: 1, n1: 2, mode: 2 })], { frame: 24 }), 1.3); // prettier-ignore
  assert.deepEqual(r.audio.snapshot(snap([[5, 2, 1]], 30), 1.4), [], 'the atom is gone: its change never shows'); // prettier-ignore
  const [alone] = /** @type {any[]} */ (r.audio.snapshot(snap([[5, 2, 1]], 31), 1.41));
  assert.deepEqual([alone.plan.kind, alone.plan.onsets, alone.plan.from], ['motif', ['flickDown'], T.transmuteNote(2, 1)]); // prettier-ignore
  assert.deepEqual(
    [r.audio.stats().gestures, r.audio.stats().motifs, r.audio.pending()],
    [4, 1, false],
  );
  const s = rig(); // ¹²⁷I +n, then ¹²⁸I β⁻ shown in the next Snapshot before its delivery: two gestures, in order
  s.audio.snapshot(snap([[8, 53, 74]], 50), 3);
  const held = /** @type {any[]} */ (s.audio.snapshot(snap([[8, 53, 75]], 51), 3.01));
  const grace = /** @type {any[]} */ (s.audio.snapshot(snap([[8, 54, 74]], 52), 3.02));
  const glide = /** @type {any[]} */ (s.audio.deliver(delivery([decayRow({ slot: 8, z0: 53, n0: 75, z1: 54, n1: 74, mode: 1 })], { frame: 52 }), 3.03)); // prettier-ignore
  assert.deepEqual([held, grace.map((p) => [p.plan.kind, p.plan.onsets]), glide.map((p) => [p.plan.kind, p.plan.onsets])], [[], [['grace', []]], [['glide', ['flickUp']]]]); // prettier-ignore
  const u = rig(); // the same with the β⁻ delivery before its Snapshot: the decay is the second change's
  u.audio.snapshot(snap([[8, 53, 74]], 50), 3);
  u.audio.snapshot(snap([[8, 53, 75]], 51), 3.01);
  const plain = /** @type {any[]} */ (u.audio.deliver(delivery([decayRow({ slot: 8, z0: 53, n0: 75, z1: 54, n1: 74, mode: 1 })], { frame: 52 }), 3.02)); // prettier-ignore
  const paired = /** @type {any[]} */ (u.audio.snapshot(snap([[8, 54, 74]], 52), 3.03));
  assert.deepEqual([plain.map((p) => [p.plan.kind, p.plan.onsets]), paired.map((p) => [p.plan.kind, p.plan.onsets])], [[['grace', []]], [['glide', ['flickUp']]]]); // prettier-ignore
  const free = delivery([decayRow({ frame: 40, slot: -1, z0: 0, n0: 1, z1: 1, n1: 0, mode: 1, parent_particle: 42 })]); // prettier-ignore
  assert.deepEqual([T.atomDecays(free), r.audio.deliver(free, 1.5), r.audio.pending()], [[], [], false], 'a free neutron: no motif'); // prettier-ignore
});

test('a burst of 12 is three gestures and one strum, Z changes first; the strum takes the next for 0.3 s; never above four', () => {
  const r = rig({ view: true });
  const ids = Array.from({ length: 12 }, (_, i) => i + 1);
  const far = (/** @type {number} */ id) => (id === 9 ? 1200 : 300 + 10 * id); // atom 9 at the focus
  r.audio.snapshot(snap(ids.map((id) => (id <= 2 ? [id, 53, 74, far(id), 800] : [id, 1, 2, far(id), 800])), 19), 2); // prettier-ignore
  r.audio.deliver(
    delivery(
      ids.filter((id) => id > 2).map((id) => beta(id)),
      { frame: 20 },
    ),
    2,
  );
  const after = ids.map((id) => (id <= 2 ? [id, 53, 75, far(id), 800] : [id, 2, 1, far(id), 800]));
  const played = /** @type {any[]} */ (r.audio.snapshot(snap(after, 20), 2));
  const singles = played.filter((p) => p.plan.kind !== 'strum');
  assert.deepEqual(singles.map((p) => p.plan.id), [9, 11, 12], 'Z changes first, then the nearer the focus'); // prettier-ignore
  assert.ok(
    singles.every((p) => p.plan.kind === 'glide'),
    'the N-only changes of atoms 1 and 2 join the strum',
  );
  const strum = played.find((p) => p.plan.kind === 'strum');
  assert.deepEqual([strum.plan.count, strum.plan.peak, strum.plan.notes.map((/** @type {any} */ n) => n.midi)], [9, STRUM_PEAK, [D3, 72, 84]]); // prettier-ignore
  assert.deepEqual([r.audio.state().sounding, r.audio.stats().strums, r.audio.stats().strummed], [TRANSMUTE_VOICES, 1, 9]); // prettier-ignore
  r.audio.snapshot(snap([...after, [13, 1, 2]], 21), 2.1);
  r.audio.deliver(delivery([beta(13, 22)], { frame: 22 }), 2.1 + STRUM_WINDOW / 2);
  r.audio.snapshot(snap([...after, [13, 2, 1]], 22), 2.1 + STRUM_WINDOW / 2);
  assert.deepEqual(
    [r.audio.stats().strummed, r.audio.stats().gestures],
    [10, 3],
    'the window takes it',
  );
  r.audio.snapshot(snap([...after, [13, 2, 1], [14, 1, 2]], 40), 3);
  r.audio.deliver(delivery([beta(14, 41)], { frame: 41 }), 3);
  const [late] = /** @type {any[]} */ (
    r.audio.snapshot(snap([...after, [13, 2, 1], [14, 2, 1]], 41), 3)
  );
  assert.deepEqual([late.plan.kind, r.audio.stats().most, r.audio.stats().stolen], ['glide', TRANSMUTE_VOICES, 0]); // prettier-ignore
  assert.ok(r.by('panner').length > 0, 'placed in the drawn view');
});

test('nothing while the engine is off', () => {
  const r = rig({ off: true });
  assert.deepEqual([r.audio.snapshot(snap([[1, 1, 2]]), 0), r.audio.deliver(delivery([beta(1)])), r.audio.flush(1)], [null, null, null]); // prettier-ignore
  assert.deepEqual([r.engine.context, r.audio.stats().gestures], [null, 0]);
});
