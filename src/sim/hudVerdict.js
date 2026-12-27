/**
 * Pure helpers for the Experiment_HUD verdict display (Req 13.4).
 * No DOM, no SimState: safe to import from node tests.
 * @module sim/hudVerdict
 */

/** Verdict order, lowest first. NONE means no expected product threshold is met yet. */
export const VERDICT_ORDER = Object.freeze(['NONE', 'PARTIAL', 'COMPLETE']);

/**
 * Rank of a verdict in VERDICT_ORDER, or -1 for unknown values.
 * @param {unknown} v
 * @returns {number}
 */
export function verdictRank(v) {
  return typeof v === 'string' ? VERDICT_ORDER.indexOf(v) : -1;
}

/**
 * Running maximum of verdicts. An unknown or invalid `prev` counts as NONE.
 * An unknown or invalid `current` leaves the previous highest verdict unchanged.
 * @param {unknown} prev  highest verdict so far
 * @param {unknown} current  verdict observed this poll
 * @returns {'NONE'|'PARTIAL'|'COMPLETE'}
 */
export function nextHighestVerdict(prev, current) {
  const p = Math.max(verdictRank(prev), 0);
  const c = verdictRank(current);
  return /** @type {any} */ (VERDICT_ORDER[Math.max(p, c)]);
}

/**
 * @typedef {object} ProductRow
 * @property {string} formula
 * @property {number} count
 * @property {number} min_count
 * @property {string} verdict
 * @property {boolean} met
 */

/**
 * Compare detected formula counts with an experiment's expected_products.
 * @param {{ formula: string, min_count: number, verdict: string }[]} expected
 * @param {Map<string, number>} counts  formula → number of detected molecules
 * @returns {{ rows: ProductRow[], verdict: 'NONE'|'PARTIAL'|'COMPLETE' }}
 */
export function evaluateProducts(expected, counts) {
  /** @type {'NONE'|'PARTIAL'|'COMPLETE'} */
  let verdict = 'NONE';
  const rows = (expected ?? []).map((p) => {
    const count = counts.get(p.formula) ?? 0;
    const met = count >= p.min_count;
    if (met) verdict = nextHighestVerdict(verdict, p.verdict);
    return { formula: p.formula, count, min_count: p.min_count, verdict: p.verdict, met };
  });
  return { rows, verdict };
}
