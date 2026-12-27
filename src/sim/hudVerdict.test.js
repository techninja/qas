/**
 * Property test for the Experiment_HUD highest verdict (Req 13.4).
 * Feature: physics-platform-buildout, Property 26: Highest verdict is a running maximum
 * **Validates: Requirements 13.4**
 */
// Feature: physics-platform-buildout, Property 26: Highest verdict is a running maximum
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

import { VERDICT_ORDER, verdictRank, nextHighestVerdict, evaluateProducts } from './hudVerdict.js';

const RUNS = { numRuns: 200 };
const LEVELS = ['NONE', 'PARTIAL', 'COMPLETE'];

/** Independent rank lookup for the reference model. */
const refRank = (v) => (v === 'NONE' ? 0 : v === 'PARTIAL' ? 1 : v === 'COMPLETE' ? 2 : -1);

const validVerdict = fc.constantFrom(...LEVELS);
const anyVerdict = fc.oneof(
  { weight: 4, arbitrary: validVerdict },
  {
    weight: 1,
    arbitrary: fc.oneof(
      fc.constant(null),
      fc.constant(undefined),
      fc.constantFrom('none', 'Complete', '', 'FULL', 'partial '),
      fc.string(),
      fc.integer(),
    ),
  },
);

/** Reference running maximum: unknowns are skipped, start is NONE. */
function referencePrefixMaxima(seq) {
  let best = 0;
  return seq.map((v) => {
    const r = refRank(v);
    if (r > best) best = r;
    return LEVELS[best];
  });
}

test('Property 26: folded nextHighestVerdict equals the running maximum at every prefix', () => {
  fc.assert(
    fc.property(fc.array(anyVerdict, { maxLength: 40 }), (seq) => {
      const expected = referencePrefixMaxima(seq);
      let highest = 'NONE';
      seq.forEach((v, i) => {
        const prevRank = verdictRank(highest);
        highest = nextHighestVerdict(highest, v);
        assert.ok(VERDICT_ORDER.includes(highest), `unknown result ${String(highest)}`);
        assert.ok(verdictRank(highest) >= prevRank, 'rank decreased');
        assert.equal(highest, expected[i]);
      });
    }),
    RUNS,
  );
});

test('Property 26: any prev/current pair yields a known verdict at least as high as both', () => {
  fc.assert(
    fc.property(anyVerdict, anyVerdict, (prev, current) => {
      const out = nextHighestVerdict(prev, current);
      assert.ok(VERDICT_ORDER.includes(out));
      assert.equal(refRank(out), Math.max(refRank(prev), refRank(current), 0));
    }),
    RUNS,
  );
});

test('Property 26: nextHighestVerdict is idempotent on valid verdicts', () => {
  fc.assert(
    fc.property(validVerdict, (x) => {
      assert.equal(nextHighestVerdict(x, x), x);
    }),
    RUNS,
  );
});

test('Property 26: final highest verdict is independent of sequence order', () => {
  fc.assert(
    fc.property(
      fc
        .array(validVerdict, { maxLength: 20 })
        .chain((seq) =>
          fc.tuple(
            fc.constant(seq),
            fc.shuffledSubarray(seq, { minLength: seq.length, maxLength: seq.length }),
          ),
        ),
      ([seq, perm]) => {
        const fold = (s) => s.reduce((acc, v) => nextHighestVerdict(acc, v), 'NONE');
        const max = LEVELS[Math.max(0, ...seq.map(refRank))];
        assert.equal(fold(seq), max);
        assert.equal(fold(perm), max);
      },
    ),
    RUNS,
  );
});

test('Property 26: evaluateProducts verdict is the max tier among met products', () => {
  const formulas = ['H2O', 'H2', 'O2', 'CO2', 'NH3'];
  const product = fc.record({
    formula: fc.constantFrom(...formulas),
    min_count: fc.integer({ min: 0, max: 5 }),
    verdict: validVerdict,
  });
  const counts = fc
    .array(fc.tuple(fc.constantFrom(...formulas), fc.integer({ min: 0, max: 6 })), { maxLength: 5 })
    .map((pairs) => new Map(pairs));
  fc.assert(
    fc.property(fc.array(product, { maxLength: 6 }), counts, (expected, countMap) => {
      const { rows, verdict } = evaluateProducts(expected, countMap);
      let best = 0;
      expected.forEach((p, i) => {
        const c = countMap.get(p.formula) ?? 0;
        const met = c >= p.min_count;
        assert.equal(rows[i].count, c);
        assert.equal(rows[i].met, met);
        if (met) best = Math.max(best, refRank(p.verdict));
      });
      assert.equal(rows.length, expected.length);
      assert.equal(verdict, LEVELS[best]);
    }),
    RUNS,
  );
});
