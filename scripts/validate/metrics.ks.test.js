// Feature: physics-platform-buildout, Property 35: Kolmogorov–Smirnov statistic is well formed
/**
 * Property 35: for any two non-empty samples a and b, ksTwoSample(a, b).D lies
 * in [0, 1], equals ksTwoSample(b, a).D, and is 0 when a and b hold the same
 * multiset of values. Also checks D against a brute-force sup|F_a − F_b|, D = 1
 * for disjoint ranges, p ∈ [0, 1], and invariance under strictly monotone maps.
 * **Validates: Requirements 19.10**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { ksTwoSample } from './metrics.js';

const RUNS = { numRuns: 200 };

/** Small integer range so samples carry many ties. */
const tied = fc.array(fc.integer({ min: -5, max: 5 }), { minLength: 1, maxLength: 40 });
/** Arbitrary finite doubles (no NaN), mostly distinct. */
const wide = fc.array(fc.double({ min: -1e6, max: 1e6, noNaN: true }), {
  minLength: 1,
  maxLength: 40,
});
const sample = fc.oneof(tied, wide);

/** Brute-force D: max over all sample points x of |F_a(x) − F_b(x)|, in integers then divided once. */
function bruteD(/** @type {number[]} */ a, /** @type {number[]} */ b) {
  const n = a.length,
    m = b.length;
  let best = 0;
  for (const x of [...a, ...b]) {
    const ca = a.filter((v) => v <= x).length,
      cb = b.filter((v) => v <= x).length;
    best = Math.max(best, Math.abs(ca * m - cb * n));
  }
  return best / (n * m);
}

test('Property 35: D ∈ [0,1], p ∈ [0,1], and D(a,b) = D(b,a)', () => {
  fc.assert(
    fc.property(sample, sample, (a, b) => {
      const ab = ksTwoSample(a, b),
        ba = ksTwoSample(b, a);
      assert.ok(ab.D >= 0 && ab.D <= 1, `D=${ab.D}`);
      assert.ok(ab.p >= 0 && ab.p <= 1, `p=${ab.p}`);
      assert.equal(ab.D, ba.D);
      assert.equal(ab.p, ba.p);
    }),
    RUNS,
  );
});

test('Property 35: D = 0 for the same multiset (permuted, with duplicates)', () => {
  fc.assert(
    fc.property(sample, fc.integer({ min: 1, max: 3 }), fc.integer(), (a, k, seed) => {
      const rep = Array.from({ length: k }, () => a).flat();
      // Deterministic shuffle of the replicated sample.
      let s = seed >>> 0;
      const shuffled = [...a];
      for (let i = shuffled.length - 1; i > 0; i--) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const j = s % (i + 1);
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      assert.equal(ksTwoSample(a, shuffled).D, 0);
      assert.equal(ksTwoSample(a, rep).D, 0); // k copies of a has the same ECDF as a
      assert.equal(ksTwoSample(a, a).p, 1);
    }),
    RUNS,
  );
});

test('Property 35: D = 1 for disjoint ranges', () => {
  fc.assert(
    fc.property(tied, tied, (a, b) => {
      const shifted = b.map((v) => v + 11); // every value of shifted exceeds max(a) ≤ 5
      assert.equal(ksTwoSample(a, shifted).D, 1);
      assert.equal(ksTwoSample(shifted, a).D, 1);
    }),
    RUNS,
  );
});

test('Property 35: D equals the brute-force sup |F_a − F_b| over all sample points', () => {
  fc.assert(
    fc.property(sample, sample, (a, b) => {
      assert.equal(ksTwoSample(a, b).D, bruteD(a, b));
    }),
    RUNS,
  );
});

test('Property 35: D and p invariant under a strictly monotone map of both samples', () => {
  // x ↦ x³ + 3x − 7 is strictly increasing and exact on small integers.
  const f = (/** @type {number} */ x) => x * x * x + 3 * x - 7;
  fc.assert(
    fc.property(tied, tied, (a, b) => {
      const r0 = ksTwoSample(a, b),
        r1 = ksTwoSample(a.map(f), b.map(f));
      const r2 = ksTwoSample(
        a.map((x) => -x),
        b.map((x) => -x),
      ); // decreasing map
      assert.equal(r1.D, r0.D);
      assert.equal(r1.p, r0.p);
      assert.equal(r2.D, r0.D);
    }),
    RUNS,
  );
});

test('ksTwoSample throws on an empty sample', () => {
  assert.throws(() => ksTwoSample([], [1]), RangeError);
  assert.throws(() => ksTwoSample([1], []), RangeError);
});
