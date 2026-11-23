/**
 * Baseline_Test side of the Fidelity_Report (Req 19.4, 19.7, 19.8): turn the
 * per-preset `fold.checkRows` results into `fidelityVerdict` test records,
 * apply Threshold_Update approval gating, and build the Req 19.7 details for
 * failing tests.
 *
 * - Known failures: a test that fails under the baseline variant and has a
 *   `fold.KNOWN_FAILURES` rule (T5) counts as passing for the candidate when
 *   the rule says the candidate is not worse. It is marked `knownFailure`.
 * - Approval gating: for a failing test, each threshold record the measured
 *   value violates gets a suggested update (the measured value). The test
 *   has `passWithUpdate`, and it is approved only if every violated record
 *   has an "Approved Threshold Updates" row in `UPGRADE_TODO.md` whose new
 *   value the measurement satisfies. The comparison uses ≥/≤/= on the
 *   threshold direction (strict `<` rules such as `ke<2.0` are read as ≤).
 * Approval gating is in `fidelityGate.js` (re-exported here).
 * @module scripts/validate/fidelityTests
 */
import { KNOWN_FAILURES } from './fold.js';
import { gate } from './fidelityGate.js';
export { parseMetric, measured, satisfies, gate } from './fidelityGate.js';

/** Reference_Dataset entry each Baseline_Test threshold stands for (Req 19.7). */
export const TEST_REFS = Object.freeze({
  T1: 'bond.H-O.D',
  T2: 'bond.H-O.D',
  T3: 'bond.H-O.D',
  T4: 'bond.H-H.D',
  T5: 'bond.H-O.D',
  T6: 'ar2.well_depth',
  T7: 'h2o.theta_hoh',
  T8: 'mb.speed_distribution',
  T9: 'bond.F-H.D',
  T10: null,
  T11: 'bond.O-O-single.D',
  T14: 'ar2.well_depth',
});
/** Reference entry summary for the report. @param {any} doc @param {string | null} id */
const refSummary = (doc, id) => {
  const e = id ? doc.entries.find((x) => x.id === id) : null;
  return e
    ? {
        id: e.id,
        value: e.value,
        unit: e.unit,
        uncertainty: e.uncertainty,
        kind: e.kind,
        citation: e.source?.citation ?? '',
      }
    : null;
};
/**
 * Verdict test records and per-test details.
 * @param {Record<string, any>} base - Test id → result under the baseline variant.
 * @param {Record<string, any>} cand - Test id → result under the candidate.
 * @param {{ doc: any, md: string, ids?: string[] }} ctx
 */
export function testRecords(base, cand, { doc, md, ids = Object.keys(cand) }) {
  const tests = [],
    details = [],
    approvedUpdates = [];
  for (const id of ids) {
    const b = base[id],
      c = cand[id];
    if (!c) continue;
    const rule = KNOWN_FAILURES[id];
    const knownFailure =
      !c.pass && b && !b.pass && !!rule && rule(b.stderr?.[0] ?? '', c.stderr?.[0] ?? '');
    if (c.pass || knownFailure) {
      tests.push({ id, pass: true, ...(knownFailure ? { knownFailure } : {}) });
      continue;
    }
    const g = gate(id, c.metric, md);
    tests.push({ id, pass: false, passWithUpdate: g.passWithUpdate });
    if (g.approved) approvedUpdates.push(id);
    details.push({
      test: id,
      oldThreshold: {
        expected: c.expected ?? '',
        records: g.violated.map(({ key, direction, old }) => ({ key, direction, value: old })),
      },
      measured: c.metric,
      reference: refSummary(doc, TEST_REFS[id] ?? null),
      suggestedUpdates: g.violated
        .filter((v) => v.measured !== null)
        .map((v) => ({ key: v.key, old: v.old, new: v.suggested })),
      approved: g.approved,
      approvals: g.violated.map((v) => v.approval).filter(Boolean),
    });
  }
  return { tests, details, approvedUpdates };
}
/** `passed/total` for one preset. @param {Record<string, any>} res @param {string[]} ids */
export const tally = (res, ids) => `${ids.filter((id) => res[id]?.pass).length}/${ids.length}`;
