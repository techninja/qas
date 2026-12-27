/**
 * The Element_Chord (task 26.2), pure: the chord is the Element_Notes of the
 * four most abundant elements, each at its most populous isotope in its
 * block timbre and weighted CHORD_PEAK·√share, whatever order the census
 * lists them in (the per-species voices folded in). The temperature shape:
 * `audioChordShape.test.js`.
 *
 * **Validates: Requirements 33.3, 33.16, 33.30**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { CHORD_MAX, CHORD_PEAK, elementCensus, elementChord } from './audioChord.js';
import { elementVoice } from './audioElement.js';
import { ELEMENTS } from '#data/elements.js';
import { EL_SYMBOLS } from '#sim/elementTable.js';

const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
const el = (/** @type {string} */ s) => EL_SYMBOLS.indexOf(s);
/** A census row. */
const row = (/** @type {string} */ s, /** @type {number} */ mass, /** @type {number} */ count) => ({
  key: `${s}:${mass}`,
  el: el(s),
  mass,
  count,
});

test('the chord is the four most abundant elements, weighted by √share, at their Element_Notes', () => {
  const census = [
    row('O', 15.999, 30),
    row('H', 1.008, 20),
    row('H', 2.014, 25),
    row('C', 12.011, 12),
    row('Fe', 55.845, 8),
    row('N', 14.007, 5),
  ];
  const total = 100;
  const chord = elementChord(census);
  assert.deepEqual(
    chord.map((n) => [EL_SYMBOLS[n.el], n.count, n.mass]),
    [
      ['H', 45, 2.014],
      ['O', 30, 15.999],
      ['C', 12, 12.011],
      ['Fe', 8, 55.845],
    ],
    'H (45 atoms) at its most populous isotope, D; N (5) is fifth',
  );
  for (const n of chord) {
    assert.deepEqual({ freq: n.freq, timbre: n.timbre }, elementVoice(n.el, n.mass));
    near(n.gain, CHORD_PEAK * Math.sqrt(n.count / total));
  }
  assert.deepEqual(
    chord.map((n) => [Math.round(n.freq), n.timbre]),
    [
      [220, 'sine'],
      [330, 'triangle'],
      [262, 'triangle'],
      [131, 'bell'],
    ],
    'D one degree under H C4, O E4, C C4, Fe C3',
  );
  const dorian = elementChord(census, 'dorian', 'D');
  assert.deepEqual(
    dorian.map((n) => n.freq),
    chord.map((n) => elementVoice(n.el, n.mass, 'dorian', 'D')?.freq),
  );
  assert.equal(
    elementChord([row('H', 2.014, 3), row('H', 1.008, 3)])[0].mass,
    1.008,
    'tie: lighter',
  );
  assert.deepEqual(
    elementChord([{ key: 'x', el: 99, mass: 1, count: 9 }]),
    [],
    'no note, no chord',
  );
  assert.deepEqual(elementChord([]), []);
});

/** Element indices and isotope masses for the property: every kernel element. */
const SPECIES = EL_SYMBOLS.flatMap((s) =>
  /** @type {any} */ (ELEMENTS[s]?.isotopes ?? [1]).map((/** @type {number} */ mass) => ({
    el: el(s),
    mass,
  })),
);

test('Property 33: the chord is the abundance-ranked top elements, in any census order', () => {
  const census = fc
    .uniqueArray(fc.integer({ min: 0, max: SPECIES.length - 1 }), { minLength: 1, maxLength: 14 })
    .chain((ids) =>
      fc.tuple(
        fc.constant(ids),
        fc.array(fc.integer({ min: 1, max: 40 }), { minLength: ids.length, maxLength: ids.length }),
      ),
    )
    .map(([ids, counts]) => ids.map((i, k) => ({ key: `${i}`, ...SPECIES[i], count: counts[k] })));
  fc.assert(
    fc.property(census, fc.func(fc.integer()), (rows, order) => {
      const shuffled = rows
        .map((r, i) => ({ r, k: order(i) }))
        .sort((a, b) => a.k - b.k)
        .map((x) => x.r);
      const chord = elementChord(rows);
      assert.deepEqual(elementChord(shuffled), chord, 'order-independent');
      // An independent oracle: element totals ranked by count, then element index.
      const totals = new Map();
      for (const r of rows) totals.set(r.el, (totals.get(r.el) ?? 0) + r.count);
      const top = [...totals].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, CHORD_MAX);
      assert.deepEqual(
        chord.map((n) => [n.el, n.count]),
        top,
      );
      const sum = chord.reduce((s, n) => s + n.gain, 0);
      assert.ok(sum <= CHORD_PEAK * Math.sqrt(CHORD_MAX) + 1e-12, 'subtle: bounded sum');
      for (const n of chord) {
        const best = Math.max(...rows.filter((r) => r.el === n.el).map((r) => r.count));
        const lightest = Math.min(
          ...rows.filter((r) => r.el === n.el && r.count === best).map((r) => r.mass),
        );
        assert.equal(n.mass, lightest, 'its most populous isotope, the lighter on a tie');
      }
      assert.deepEqual(elementCensus(shuffled), elementCensus(rows));
    }),
  );
});
