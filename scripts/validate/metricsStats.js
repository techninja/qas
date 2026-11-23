/**
 * Statistics, scoring, and audit formulas for the Fidelity_Report (design §9,
 * Req 19.4, 19.5, 19.10, 21.1, 21.4). All functions are pure. Harmonic
 * frequency and correction-candidate formulas are in `metricsHarmonic.js`
 * (re-exported here).
 * @module scripts/validate/metricsStats
 */
/** @typedef {number[] | Record<string, number>} Errors Realism_Metric errors, by index or by reference id */
/** @typedef {{ id: string, pass: boolean, passWithUpdate?: boolean }} TestResult */
/**
 * @typedef {object} VerdictInput
 * @property {Errors} base
 * @property {Errors} cand
 * @property {TestResult[]} tests
 * @property {string} [candidate]
 * @property {readonly string[]} [required]
 * @property {readonly string[]} [approvedUpdates]
 */

export * from './metricsHarmonic.js';
export { kolmogorovQ, ksTwoSample } from './metricsKs.js';

/** Largest allowed growth of one Realism_Metric error under Realism_Gain (5 percentage points). */
export const MAX_ERROR_GROWTH = 0.05;
/** Tests a candidate preset must pass in addition to every Baseline_Test (Req 10.10, 10.11). */
export const REQUIRED_TESTS = Object.freeze({ 'noble-wall': Object.freeze(['T6', 'T14']) });

/** Realism_Metric error |sim − ref| / |ref|; the absolute error |sim| when ref = 0 (e.g. an exact zero target). */
export function relError(/** @type {number} */ sim, /** @type {number} */ ref) {
  return ref === 0 ? Math.abs(sim) : Math.abs(sim - ref) / Math.abs(ref);
}
/** Values of `e` in a fixed order (array order, or sorted keys). @param {Errors} e */
const values = (e) =>
  Array.isArray(e)
    ? e
    : Object.keys(e)
        .sort()
        .map((k) => e[k]);
/** Fidelity_Score: mean Realism_Metric error. Throws on an empty list. @param {Errors} errors */
export function fidelityScore(errors) {
  const v = values(errors);
  if (!v.length) throw new RangeError('fidelityScore: no Realism_Metrics');
  return v.reduce((s, x) => s + x, 0) / v.length;
}
/** Paired [base, cand] errors; throws when the two lists do not cover the same metrics. @param {Errors} base @param {Errors} cand */
function pairs(base, cand) {
  if (Array.isArray(base) !== Array.isArray(cand))
    throw new TypeError('realismGain: mixed array/object error lists');
  const kb = Array.isArray(base) ? base.map((_, k) => String(k)) : Object.keys(base).sort();
  const kc = Array.isArray(cand) ? cand.map((_, k) => String(k)) : Object.keys(cand).sort();
  if (kb.join('\0') !== kc.join('\0'))
    throw new RangeError('realismGain: baseline and candidate cover different metrics');
  return values(base).map((b, k) => [b, values(cand)[k]]);
}
/**
 * Float slack for the Realism_Gain comparisons: sums of decimal errors carry
 * rounding noise of ~1e-16 (0.12 + 0.18 + 0.3 ≠ 0.1 + 0.2 + 0.3, 0.55 − 0.5 > 0.05),
 * so a tie must not read as a gain and a growth of exactly 0.05 must not read as more.
 */
export const GAIN_EPS = 1e-12;
/**
 * Realism_Gain: score(cand) < score(base) (strict, so a tie is no gain) and
 * for every metric err_cand − err_base ≤ 0.05 (exactly 0.05 is allowed),
 * both up to `GAIN_EPS`.
 * @param {Errors} base @param {Errors} cand
 */
export function realismGain(base, cand) {
  const ps = pairs(base, cand);
  return (
    fidelityScore(cand) < fidelityScore(base) - GAIN_EPS &&
    ps.every(([b, c]) => c - b <= MAX_ERROR_GROWTH + GAIN_EPS)
  );
}
/**
 * Accept/keep decision (Req 19.4, 19.5, 19.8, 5.8/5.9, 10.10/10.11).
 * A Baseline_Test counts as passing when `pass` is true, or when it fails the
 * old threshold, passes an updated one (`passWithUpdate`), and its id is in
 * `approvedUpdates` (an "Approved Threshold Updates" row in UPGRADE_TODO.md).
 * Every id in `required` (default `REQUIRED_TESTS[candidate]`) must be present
 * in `tests` and pass. Accept iff Realism_Gain holds and no test fails.
 * @param {VerdictInput} input
 * @returns {{ verdict: 'accept' | 'keep-baseline', realismGain: boolean, score: { base: number, cand: number },
 *             failing: string[], unapproved: string[], missing: string[] }}
 */
export function fidelityVerdict({ base, cand, tests, candidate, required, approvedUpdates = [] }) {
  const req =
    required ??
    (candidate ? (REQUIRED_TESTS[/** @type {keyof REQUIRED_TESTS} */ (candidate)] ?? []) : []);
  const approved = new Set(approvedUpdates);
  const ok = (/** @type {TestResult} */ t) =>
    t.pass || (t.passWithUpdate === true && approved.has(t.id));
  const failing = tests.filter((t) => !ok(t)).map((t) => t.id);
  const unapproved = tests
    .filter((t) => !t.pass && t.passWithUpdate === true && !approved.has(t.id))
    .map((t) => t.id);
  const missing = req.filter((id) => !tests.some((t) => t.id === id));
  const gain = realismGain(base, cand);
  const accept = gain && failing.length === 0 && missing.length === 0;
  return {
    verdict: accept ? 'accept' : 'keep-baseline',
    realismGain: gain,
    score: { base: fidelityScore(base), cand: fidelityScore(cand) },
    failing,
    unapproved,
    missing,
  };
}
