/**
 * Property test for the Fidelity_Report accept/keep rule in `metrics.js`.
 * The reference below is written from design.md Property 34 and Req 19.8:
 * errors are generated on a 0.01 grid so the reference decides in exact
 * integer hundredths, where "lower score", "a tie" and "grows by exactly 0.05"
 * have no rounding noise.
 * **Validates: Requirements 5.8, 5.9, 10.10, 10.11, 19.4, 19.5, 20.6**
 */
// Feature: physics-platform-buildout, Property 34: Fidelity acceptance rule
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { fidelityVerdict, realismGain, fidelityScore } from './metrics.js';

const POOL = ['T1', 'T2', 'T3', 'T5', 'T6', 'T7', 'T14', 'T16'];
const CANDIDATES = [undefined, 'conservative-bo', 'noble-wall', 'uff-lj'];

/**
 * Reference rule. `b`, `c` are integer hundredths. Accept iff the mean error
 * drops (same metric count, so sum(c) < sum(b)), no error grows by more than
 * 5 hundredths, and every Baseline_Test passes: `pass`, or an approved
 * Threshold_Update it passes (Req 19.8). For `noble-wall`, T6 and T14 must
 * also be present and pass (Req 10.10, 10.11).
 */
function reference({ b, c, tests, candidate, approved }) {
  const sum = (/** @type {number[]} */ v) => v.reduce((s, x) => s + x, 0);
  const gain = sum(c) < sum(b) && b.every((bk, k) => c[k] - bk <= 5);
  const passes = (t) => t.pass === true || (t.passWithUpdate === true && approved.includes(t.id));
  const failing = tests.filter((t) => !passes(t)).map((t) => t.id);
  const unapproved = tests
    .filter((t) => !t.pass && t.passWithUpdate === true && !approved.includes(t.id))
    .map((t) => t.id);
  const required = candidate === 'noble-wall' ? ['T6', 'T14'] : [];
  const missing = required.filter((id) => !tests.some((t) => t.id === id));
  const accept = gain && failing.length === 0 && missing.length === 0;
  return {
    verdict: accept ? 'accept' : 'keep-baseline',
    realismGain: gain,
    failing,
    unapproved,
    missing,
  };
}

/** Baseline errors and a candidate built from per-metric deltas; `tie` forces sum(delta) = 0. */
const errorsArb = fc
  .record({
    b: fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 1, maxLength: 6 }),
    d: fc.array(fc.integer({ min: -12, max: 8 }), { minLength: 6, maxLength: 6 }),
    tie: fc.boolean(),
    keyed: fc.boolean(),
  })
  .map(({ b, d, tie, keyed }) => {
    const ds = d.slice(0, b.length);
    if (tie && ds.length > 1) ds[ds.length - 1] = -ds.slice(0, -1).reduce((s, x) => s + x, 0);
    const c = b.map((bk, k) => Math.max(0, bk + ds[k]));
    return { b, c, keyed };
  });

const testsArb = fc.subarray(POOL).chain((ids) =>
  fc.tuple(
    ...ids.map((id) =>
      fc
        .record({
          pass: fc.boolean(),
          passWithUpdate: fc.option(fc.boolean(), { nil: undefined }),
        })
        .map((r) => ({ id, ...r })),
    ),
  ),
);

/** Hundredths → error list, as an array or as an object keyed by reference id (candidate keys inserted in reverse). */
function shape(/** @type {number[]} */ v, keyed, reverse = false) {
  const xs = v.map((x) => x / 100);
  if (!keyed) return xs;
  const entries = xs.map((x, k) => [`ref-${k}`, x]);
  return Object.fromEntries(reverse ? entries.reverse() : entries);
}

test('Property 34: fidelityVerdict matches the reference accept/keep rule', () => {
  fc.assert(
    fc.property(
      errorsArb,
      testsArb,
      fc.subarray(POOL),
      fc.constantFrom(...CANDIDATES),
      ({ b, c, keyed }, tests, approved, candidate) => {
        const got = fidelityVerdict({
          base: shape(b, keyed),
          cand: shape(c, keyed, true),
          tests,
          candidate,
          approvedUpdates: approved,
        });
        const want = reference({ b, c, tests, candidate, approved });
        assert.deepEqual(
          {
            verdict: got.verdict,
            realismGain: got.realismGain,
            failing: got.failing,
            unapproved: got.unapproved,
            missing: got.missing,
          },
          want,
        );
        assert.ok(Math.abs(got.score.base - b.reduce((s, x) => s + x, 0) / 100 / b.length) < 1e-12);
        assert.ok(Math.abs(got.score.cand - c.reduce((s, x) => s + x, 0) / 100 / c.length) < 1e-12);
      },
    ),
    { numRuns: 200 },
  );
});

test('Property 34 boundaries: ties, exactly +0.05 growth, float noise', () => {
  // Decimal tie whose float sums differ (0.12 + 0.18 + 0.3 < 0.1 + 0.2 + 0.3 in doubles): no gain.
  assert.equal(realismGain([0.1, 0.2, 0.3], [0.12, 0.18, 0.3]), false);
  assert.equal(realismGain([0.2, 0.2], [0.2, 0.2]), false);
  // Growth of exactly 0.05 is allowed, even where 0.55 − 0.5 > 0.05 in doubles.
  assert.equal(realismGain([0.5, 0.5], [0.55, 0.3]), true);
  assert.equal(realismGain([0.7, 0.5], [0.75, 0.3]), true);
  assert.equal(realismGain([0, 0.5], [0.05, 0.3]), true);
  // Just over 0.05 is rejected.
  assert.equal(realismGain([0.5, 0.5], [0.551, 0.3]), false);
  assert.equal(realismGain([0.5, 0.5], [0.5 + 0.05 + 1e-9, 0.3]), false);
  // Smallest real improvement on the grid is still a gain.
  assert.equal(realismGain([0.1, 0.2, 0.3], [0.1, 0.2, 0.29]), true);
  // Approval only rescues a test that passes its updated threshold.
  const gain = { base: [0.5], cand: [0.4] };
  assert.equal(
    fidelityVerdict({ ...gain, tests: [{ id: 'T2', pass: false }], approvedUpdates: ['T2'] })
      .verdict,
    'keep-baseline',
  );
  assert.equal(
    fidelityVerdict({
      ...gain,
      tests: [{ id: 'T2', pass: false, passWithUpdate: true }],
      approvedUpdates: ['T2'],
    }).verdict,
    'accept',
  );
  // noble-wall needs T6 and T14 present; an explicit `required` overrides the table.
  const t6 = [{ id: 'T6', pass: true }];
  assert.deepEqual(fidelityVerdict({ ...gain, tests: t6, candidate: 'noble-wall' }).missing, [
    'T14',
  ]);
  assert.equal(
    fidelityVerdict({ ...gain, tests: t6, candidate: 'noble-wall', required: ['T6'] }).verdict,
    'accept',
  );
  // Mismatched metric sets and empty lists are errors, not verdicts.
  assert.throws(() => realismGain({ a: 0.1 }, { b: 0.1 }), RangeError);
  assert.throws(() => realismGain([0.1], [0.1, 0.2]), RangeError);
  assert.throws(() => fidelityScore([]), RangeError);
});
