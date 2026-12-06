/**
 * The Element_Chord's temperature shape (task 26.2), pure: the pad's
 * low-pass cutoff (brightness) and arpeggio rate (movement) rise with the
 * heat of the unchanged Temperature_Coupling curve, at the design's values at
 * 0, 300, 1000 and 3000 K; each note's sway range and crest; the duck depth.
 *
 * **Validates: Requirements 33.4, 33.5**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHORD_CUTOFF,
  CHORD_DUCK,
  CHORD_MAX,
  CHORD_MOVE,
  CHORD_SWAY,
  chordCutoff,
  chordRate,
  chordSway,
  duckGain,
} from './audioChord.js';
import { heat } from './audioAmbience.js';

const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('brightness and movement rise with the heat of the unchanged coupling curve', () => {
  const at = [0, 300, 1000, 3000].map((T) => [chordCutoff(heat(T)), chordRate(heat(T))]);
  assert.deepEqual(at[0], [CHORD_CUTOFF.lo, CHORD_MOVE.lo], 'dark and slow cold');
  near(at[3][0], CHORD_CUTOFF.hi);
  near(at[3][1], CHORD_MOVE.hi);
  const want = [
    [934, 0.4],
    [1508, 0.7],
  ];
  at.slice(1, 3).forEach(([c, r], i) => {
    assert.ok(Math.abs(c - want[i][0]) < 1, `cutoff ${c}`);
    assert.ok(Math.abs(r - want[i][1]) < 0.01, `rate ${r}`);
  });
  let prev = [0, 0];
  for (let T = 0; T <= 2e4; T += 7.3) {
    const now = [chordCutoff(heat(T)), chordRate(heat(T))];
    assert.ok(now[0] >= prev[0] && now[1] >= prev[1], `T ${T}`);
    assert.ok(now[0] <= CHORD_CUTOFF.hi + 1e-9 && now[1] <= CHORD_MOVE.hi + 1e-9);
    prev = now;
  }
  assert.deepEqual([chordCutoff(NaN), chordRate(-1)], [CHORD_CUTOFF.lo, CHORD_MOVE.lo]);
  assert.ok(CHORD_CUTOFF.hi <= 2400, 'no hiss: the pad stays below 2.4 kHz');
});

test('each note sways between 1 − CHORD_SWAY and 1, its crest k/n of a cycle on; the duck depth', () => {
  for (let n = 1; n <= CHORD_MAX; n++)
    for (let k = 0; k < n; k++) {
      near(chordSway(k / n, k, n), 1);
      near(chordSway(k / n + 0.5, k, n), 1 - CHORD_SWAY);
      for (let p = 0; p < 2; p += 0.01) {
        const s = chordSway(p, k, n);
        assert.ok(s >= 1 - CHORD_SWAY - 1e-12 && s <= 1 + 1e-12);
      }
    }
  near(duckGain(), 10 ** (-CHORD_DUCK / 20));
  assert.ok(CHORD_DUCK >= 3 && CHORD_DUCK <= 9, 'a few dB');
});
