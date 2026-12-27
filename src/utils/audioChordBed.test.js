/**
 * The Element_Chord pad voice (task 26.2) over the fake AudioContext: each
 * note in its block timbre through the pad's low-pass and duck gain into the
 * destination, ramped in and swaying from the lowest note up, re-pitched in
 * place, faded when its element leaves, ducked and released, hushed and
 * stopped, and fading on its own with no frame; a repeated frame sequence
 * schedules exactly the same automation (deterministic).
 *
 * **Validates: Requirements 33.3, 33.4, 33.5, 33.6, 33.7**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHORD_SWAY, chordCutoff, duckGain, elementChord } from './audioChord.js';
import { CHORD_ATTACK, CHORD_HOLD, CHORD_TAU, createChordBed } from './audioChordBed.js';
import { LOWPASS_Q } from './audioTimbre.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';
import { fakeAudioContext, lastTarget, nodesOf } from './audioTestKit.js';

const FRAME = 1 / 60;
const row = (/** @type {string} */ s, /** @type {number} */ count) => ({
  key: s,
  el: EL_SYMBOLS.indexOf(s),
  mass: 0,
  count,
});
/** Water's chord: H (a sine, C4) twice as abundant as O (a triangle, E4). */
const WATER = elementChord([row('H', 2), row('O', 1)]);

/** A pad into a gain on a fresh fake context, and a runner of `n` frames at heat `h`. */
function rig() {
  const ctx = /** @type {any} */ (fakeAudioContext());
  const dest = ctx.createGain();
  const bed = createChordBed(ctx, dest);
  const [lp] = nodesOf(ctx, 'biquad');
  const duck = lp.outputs[0];
  /** @param {number} n @param {number} h @param {any} [notes] @param {boolean} [ducked] */
  const run = (n, h, notes = WATER, ducked = false) => {
    let r;
    for (let i = 0; i < n; i++) r = bed.update(notes, h, (ctx.currentTime += FRAME), FRAME, ducked);
    return r;
  };
  /** The note gain of the oscillator at `hz` (the gain it feeds, past a triangle's own low-pass). */
  const amp = (/** @type {number} */ hz) => {
    const n = nodesOf(ctx, 'oscillator').find((x) => x.frequency.calls[0][1] === hz).outputs[0];
    return n.kind === 'biquad' ? n.outputs[0] : n;
  };
  return { ctx, dest, bed, lp, duck, run, amp };
}
/** The last non-fade target of a note gain (the one set at the frame time). */
const level = (/** @type {any} */ g) => g.gain.calls.filter((c) => c[0] === 'target').at(-2)[1];

test('each note feeds the pad low-pass and duck into the destination, in its timbre', () => {
  const r = rig();
  r.run(1, 0.5);
  assert.deepEqual([r.lp.type, r.lp.Q.value, r.duck.outputs[0]], ['lowpass', LOWPASS_Q, r.dest]);
  const [h, o] = WATER;
  const oscs = nodesOf(r.ctx, 'oscillator').flatMap((x) => [x.type, x.frequency.calls[0][1]]);
  assert.deepEqual(oscs, ['sine', h.freq, 'triangle', o.freq], 'lowest first: H C4, then O E4');
  for (const hz of [h.freq, o.freq]) assert.equal(r.amp(hz).outputs[0], r.lp);
  assert.equal(r.bed.size, 2);
});

test('notes ramp in over CHORD_ATTACK, then sway by weight from the lowest note up', () => {
  const r = rig();
  const [h, o] = WATER;
  r.run(1, 0);
  assert.equal(level(r.amp(h.freq)), 0, 'the first frame is silent: the ramp starts at 0');
  r.run(Math.round(CHORD_ATTACK / FRAME), 0);
  const g = [h, o].map((n) => level(r.amp(n.freq)) / n.gain);
  for (const s of g) assert.ok(s >= 1 - CHORD_SWAY - 1e-9 && s <= 1 + 1e-9, `sway ${s}`);
  // Two notes sway in antiphase, so their sway factors sum to 2 − CHORD_SWAY.
  assert.ok(Math.abs(g[0] + g[1] - (2 - CHORD_SWAY)) < 1e-9);
  assert.ok(Math.abs(g[0] - g[1]) > 0.01, 'one note leads');
  const last = r.amp(h.freq).gain.calls.at(-1);
  assert.deepEqual(last, ['target', 0, r.ctx.currentTime + CHORD_HOLD, CHORD_TAU.fade]);
});

test('the cutoff follows the heat; a re-pitch glides in place; a leaving element fades', () => {
  const r = rig();
  r.run(3, 0.2);
  assert.equal(lastTarget(r.lp.frequency), chordCutoff(0.2));
  assert.equal(r.run(3, 1).cutoff, chordCutoff(1));
  assert.equal(lastTarget(r.lp.frequency), chordCutoff(1));
  const [h, o] = WATER;
  const minor = elementChord([row('H', 2), row('O', 1)], 'minor', 'A');
  r.run(1, 1, minor);
  const osc = nodesOf(r.ctx, 'oscillator').find((x) => x.frequency.calls[0][1] === h.freq);
  assert.equal(lastTarget(osc.frequency), minor[0].freq);
  assert.equal(nodesOf(r.ctx, 'oscillator').length, 2, 'the same two sources');
  const oOsc = nodesOf(r.ctx, 'oscillator').find((x) => x.frequency.calls[0][1] === o.freq);
  r.run(1, 1, minor.slice(0, 1));
  assert.deepEqual([oOsc.stops.length, r.bed.size], [1, 1], 'O left: faded and stopped');
});

test('the pad ducks by CHORD_DUCK while event voices sound, and releases more slowly', () => {
  const r = rig();
  r.run(5, 0.5);
  assert.equal(r.duck.gain.calls.length, 0, 'not ducked');
  assert.equal(r.run(1, 0.5, WATER, true).ducked, true);
  const t = r.ctx.currentTime;
  assert.deepEqual(r.duck.gain.calls.at(-1), ['target', duckGain(), t, CHORD_TAU.duck]);
  r.run(3, 0.5, WATER, true);
  assert.equal(r.duck.gain.calls.length, 1, 'held, not re-scheduled');
  assert.equal(r.run(1, 0.5).ducked, false);
  const [op, to, , tau] = r.duck.gain.calls.at(-1);
  assert.deepEqual([op, to, tau], ['target', 1, CHORD_TAU.release], 'released more slowly');
  assert.ok(CHORD_TAU.release > CHORD_TAU.duck);
});

test('hush fades at once and ramps back in; stop ends every note; no frame fades it', () => {
  const r = rig();
  r.run(60, 0.5);
  const [h] = WATER;
  r.run(1, 0.5, WATER, true);
  const t = r.ctx.currentTime;
  r.bed.hush(t);
  assert.deepEqual(r.amp(h.freq).gain.calls.at(-1), ['target', 0, t, CHORD_TAU.fade]);
  assert.equal(lastTarget(r.duck.gain), 1, 'a hushed pad is not ducked');
  r.run(1, 0.5);
  assert.ok(level(r.amp(h.freq)) < 0.1 * h.gain, 'back in from the start of the ramp');
  // With no frame the last schedule fades every note CHORD_HOLD after the last frame.
  const last = r.ctx.currentTime;
  for (const o of nodesOf(r.ctx, 'oscillator'))
    assert.equal(r.amp(o.frequency.calls[0][1]).gain.calls.at(-1)[2], last + CHORD_HOLD);
  r.bed.stop(last + 0.1);
  assert.equal(r.bed.size, 0);
  assert.ok(nodesOf(r.ctx, 'oscillator').every((o) => o.stops.length === 1));
});

test('the same frame sequence schedules the same automation (an offline render repeats)', () => {
  const play = () => {
    const r = rig();
    r.run(30, 0.3);
    r.run(10, 0.8, WATER, true);
    r.run(20, 1, elementChord([row('H', 2), row('O', 1), row('C', 1), row('N', 1)]));
    r.bed.hush(r.ctx.currentTime);
    r.run(5, 0.6);
    return r.ctx.nodes.map((/** @type {any} */ n) =>
      Object.entries(n)
        .filter(([, v]) => v && typeof v === 'object' && Array.isArray(v.calls))
        .map(([k, v]) => [n.kind, k, v.calls]),
    );
  };
  const [a, b] = [play(), play()];
  assert.ok(a.flat().length > 10);
  assert.deepEqual(a, b);
});
