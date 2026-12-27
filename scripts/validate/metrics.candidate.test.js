/**
 * Property test for the `BOND_TABLE` correction-candidate predicate.
 * **Validates: Requirements 21.4**
 */
// Feature: physics-platform-buildout, Property 39: Correction candidate predicate
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { isCorrectionCandidate } from './metrics.js';

const RUNS = { numRuns: 200 };
const babs = (/** @type {bigint} */ v) => (v < 0n ? -v : v);
/**
 * Independent reference from Property 39 / Req 21.4: a candidate iff
 * |sim − ref|/|ref| > unc/|ref| + 0.05. For integer inputs and ref ≠ 0,
 * multiplying both sides by 20·|ref| > 0 gives the exact integer test
 * 20·|sim − ref| > 20·unc + |ref|. Returns the signed margin (lhs − rhs).
 */
const margin = (/** @type {number} */ sim, /** @type {number} */ ref, /** @type {number} */ unc) =>
  20n * babs(BigInt(sim) - BigInt(ref)) - (20n * BigInt(unc) + babs(BigInt(ref)));

const nonZero = fc.integer({ min: -1_000_000, max: 1_000_000 }).filter((r) => r !== 0);
const value = fc.integer({ min: -2_000_000, max: 2_000_000 });
const unc = fc.integer({ min: 0, max: 100_000 });

test('P39: matches the reference for random integer inputs (ref ≠ 0, either sign)', () => {
  fc.assert(
    fc.property(value, nonZero, unc, (s, r, u) => {
      assert.equal(isCorrectionCandidate(s, r, u), margin(s, r, u) > 0n);
    }),
    RUNS,
  );
});

test('P39: exactly at the threshold is not a candidate; one step past it is', () => {
  // |ref| = 20k so 0.05·|ref| = k is an integer; |sim − ref| = unc + k sits on the threshold.
  const k = fc.integer({ min: 1, max: 50_000 });
  fc.assert(
    fc.property(k, fc.boolean(), unc, fc.boolean(), (kk, negRef, u, below) => {
      const r = negRef ? -20 * kk : 20 * kk;
      const d = u + kk;
      const s = below ? r - d : r + d;
      assert.equal(margin(s, r, u), 0n);
      assert.equal(
        isCorrectionCandidate(s, r, u),
        false,
        `at threshold sim=${s} ref=${r} unc=${u}`,
      );
      const past = below ? s - 1 : s + 1;
      assert.equal(
        isCorrectionCandidate(past, r, u),
        true,
        `past threshold sim=${past} ref=${r} unc=${u}`,
      );
    }),
    RUNS,
  );
});

test('P39: unc = 0 reduces to relative error > 5%', () => {
  fc.assert(
    fc.property(value, nonZero, (s, r) => {
      assert.equal(
        isCorrectionCandidate(s, r, 0),
        20n * babs(BigInt(s) - BigInt(r)) > babs(BigInt(r)),
      );
    }),
    RUNS,
  );
});

test('P39: symmetric in the sign of sim − ref', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 1_000_000 }), nonZero, unc, (d, r, u) => {
      assert.equal(isCorrectionCandidate(r + d, r, u), isCorrectionCandidate(r - d, r, u));
    }),
    RUNS,
  );
});

test('P39: negating sim and ref together does not change the result', () => {
  fc.assert(
    fc.property(value, nonZero, unc, (s, r, u) => {
      assert.equal(isCorrectionCandidate(-s, -r, u), isCorrectionCandidate(s, r, u));
    }),
    RUNS,
  );
});

test('P39: monotone in |sim − ref| and in unc', () => {
  const step = fc.integer({ min: 0, max: 100_000 });
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 1_000_000 }),
      step,
      nonZero,
      unc,
      step,
      fc.boolean(),
      (d, dd, r, u, du, neg) => {
        const sgn = neg ? -1 : 1;
        // Larger deviation never turns a candidate into a non-candidate.
        if (isCorrectionCandidate(r + sgn * d, r, u))
          assert.equal(isCorrectionCandidate(r + sgn * (d + dd), r, u), true);
        // Larger uncertainty never turns a non-candidate into a candidate.
        if (!isCorrectionCandidate(r + sgn * d, r, u))
          assert.equal(isCorrectionCandidate(r + sgn * d, r, u + du), false);
      },
    ),
    RUNS,
  );
});

test('P39: real-valued inputs agree with the reference away from the threshold', () => {
  const real = fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true });
  const realRef = real.filter((r) => Math.abs(r) > 1e-3);
  const realUnc = fc.double({ min: 0, max: 1e5, noNaN: true, noDefaultInfinity: true });
  fc.assert(
    fc.property(real, realRef, realUnc, (s, r, u) => {
      const lhs = Math.abs(s - r),
        rhs = u + 0.05 * Math.abs(r);
      fc.pre(Math.abs(lhs - rhs) > 1e-9 * Math.max(1, lhs, rhs));
      assert.equal(isCorrectionCandidate(s, r, u), lhs > rhs);
    }),
    RUNS,
  );
});

test('P39: ref = 0 (undefined in the design) yields a plain false, never NaN or a throw', () => {
  // Design's ratio |sim − ref|/|ref| is undefined at ref = 0; a zero reference
  // carries no relative error, so the entry is not listed as a candidate.
  fc.assert(
    fc.property(value, unc, (s, u) => {
      const got = isCorrectionCandidate(s, 0, u);
      assert.equal(typeof got, 'boolean');
      assert.equal(got, false, `sim=${s} unc=${u}`);
    }),
    RUNS,
  );
});
