/**
 * Consonance_Scale quantisation (task 17.2): the scale and key tables, worked
 * examples, and Property 28 — the quantised pitch is a degree of the chosen
 * scale in the chosen key, quantising is idempotent, and it is non-decreasing
 * in the raw pitch.
 *
 * **Validates: Requirements 23.11, 23.12**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  DEFAULT_KEY,
  DEFAULT_SCALE,
  KEYS,
  SCALES,
  isInScale,
  keyOf,
  nearestDegree,
  noteToFreq,
  quantise,
  scaleOf,
} from './audioScale.js';

const freq = fc.double({ min: 20, max: 20000, noNaN: true });
const scale = fc.constantFrom(...Object.keys(SCALES));
const key = fc.constantFrom(...KEYS);

test('the tables: a pentatonic C default, and every scale an ascending octave from 0', () => {
  assert.deepEqual([DEFAULT_SCALE, DEFAULT_KEY], ['pentatonic', 'C']);
  assert.deepEqual(SCALES.pentatonic, [0, 2, 4, 7, 9]);
  assert.equal(KEYS.length, 12);
  for (const [name, degrees] of Object.entries(SCALES)) {
    assert.equal(degrees[0], 0, name);
    assert.ok(
      degrees.every((d, i) => i === 0 || (d > degrees[i - 1] && d < 12)),
      name,
    );
  }
  assert.equal(scaleOf('toString'), SCALES.pentatonic, 'unknown names fall back');
  assert.deepEqual([keyOf('A'), keyOf('H'), keyOf(3)], [9, 0, 0]);
});

test('worked examples: in-scale pitches stay, others snap to the nearest degree, lower on a tie', () => {
  assert.equal(quantise(440), 440, 'A is in C pentatonic');
  assert.equal(quantise(450), 440);
  assert.equal(quantise(466.16), 440, 'A♯ is one semitone from A, two from C');
  assert.ok(Math.abs(quantise(440, 'pentatonic', 'C#') - 415.3047) < 1e-3, 'A between G♯ and A♯');
  assert.equal(quantise(440, 'pentatonic', 'D'), 440, 'A is in D pentatonic');
  assert.equal(nearestDegree(63, 'major', 'C'), 62, 'E♭ ties D and E: the lower, D');
  assert.equal(quantise(311.2, 'major', 'C'), noteToFreq(64), 'a sharp E♭ goes to E');
  for (const bad of [0, -5, NaN, Infinity]) assert.ok(Number.isNaN(quantise(bad)), `${bad}`);
});

test('Property 28: event pitches land on the consonance scale', () => {
  fc.assert(
    fc.property(freq, freq, scale, key, (f1, f2, s, k) => {
      const q = quantise(f1, s, k);
      assert.ok(isInScale(q, s, k), `${q} is a degree of ${k} ${s}`);
      assert.equal(quantise(q, s, k), q, 'idempotent');
      const [lo, hi] = f1 <= f2 ? [f1, f2] : [f2, f1];
      assert.ok(quantise(lo, s, k) <= quantise(hi, s, k), 'non-decreasing');
      assert.ok(Math.abs(Math.log2(q / f1)) <= 1.5 / 12 + 1e-9, 'within half the widest gap');
    }),
    { numRuns: 500 },
  );
});
