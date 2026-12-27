/** Phase-level fidelity blockers split from fidelityGate.js. */
import { THRESHOLDS, thresholdViolations } from './thresholds.js';

/** Perf tests that must stay Target_Tests under `baseline` (Req 6.3). */
export const BASELINE_PERF = Object.freeze(['T22', 'T25']);
/**
 * Lines that block an accept verdict in a `--phase` report: unapproved
 * exceeded budgets, T22/T25 not registered as Target_Tests, and Baseline_Test
 * thresholds looser than their start values without approval (Req 3.5).
 * @param {{ id: string, budget?: { exceeded: boolean, approved: boolean, line: string | null } }[]} timings
 * @param {{ get: (id: string) => any }} registry @param {string} md
 */
export function phaseBlockers(timings, registry, md, records = THRESHOLDS) {
  const out = timings
    .filter((t) => t.budget?.exceeded && !t.budget.approved)
    .map((t) => /** @type {string} */ (t.budget?.line));
  for (const id of BASELINE_PERF)
    if (registry.get(id)?.kind !== 'target') out.push(`${id} is not registered as a Target_Test`);
  for (const { reason } of thresholdViolations(records, md)) out.push(`threshold rule: ${reason}`);
  return out;
}
