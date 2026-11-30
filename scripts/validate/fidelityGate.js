/**
 * Threshold_Update approval gating of a failing Baseline_Test (split from
 * fidelityTests.js; see that module for the rules).
 * @module scripts/validate/fidelityGate
 */
import { checkThreshold, parseApprovals, THRESHOLDS, thresholdViolations } from './thresholds.js';

/** Metric-string token per threshold key (base before `.`), where they differ. */
const TOKEN = {
  T1: { ke_ratio: 'ke', breaks: 'break' },
  T2: { ke_ratio: 'ke' },
  T4: { breaks: 'break' },
  T7: { mean_deg: 'mean', sigma_deg: 'σ' },
  T8: { ratio_h: 'H', ratio_o: 'O' },
  T9: { hf: 'HF', ff: 'FF' },
  T10: { mean_deg: 'mean', sigma_deg: 'σ' },
  T11: { oo: 'OO', ho: 'HO' },
};
/**
 * Numbers of a metric string (`bonds=30 ke=1.67 break=false`); booleans are
 * 1/0, units are stripped, non-numbers are null.
 * @param {string} metric @returns {Record<string, number | null>}
 */
export function parseMetric(metric) {
  const out = {};
  for (const [, k, v] of String(metric ?? '').matchAll(/([^\s=]+)=(\S+)/g)) {
    if (v === 'true' || v === 'false') out[k] = v === 'true' ? 1 : 0;
    else {
      const m = v.match(/^[-+]?\d*\.?\d+(?:e[-+]?\d+)?/i);
      out[k] = m ? Number(m[0]) : null;
    }
  }
  return out;
}
/** Measured value of a threshold record from a metric string. @param {import('./thresholds.js').Threshold} rec */
export function measured(rec, metric) {
  const base = rec.key.split('.')[0];
  const v = parseMetric(metric)[TOKEN[rec.test]?.[base] ?? base];
  return v === undefined ? null : v;
}
/** Does `m` satisfy limit `v` in `direction`? */
export const satisfies = (
  /** @type {string} */ direction,
  /** @type {number} */ v,
  /** @type {number} */ m,
) => (direction === 'min' ? m >= v : direction === 'max' ? m <= v : m === v);
/**
 * Approval gating of one failing test.
 * @param {string} id @param {string} metric @param {string} md - UPGRADE_TODO.md text.
 * @returns {{ violated: any[], passWithUpdate: boolean, approved: boolean }}
 */
export function gate(id, metric, md, records = THRESHOLDS) {
  const approvals = parseApprovals(md);
  const violated = records
    .filter((r) => r.test === id && !r.history)
    .map((r) => ({ rec: r, m: measured(r, metric) }))
    .filter(({ rec, m }) => m === null || !satisfies(rec.direction, rec.value, m))
    .map(({ rec, m }) => {
      const a =
        m === null
          ? undefined
          : approvals.find(
              (x) =>
                x.test === id &&
                (x.key === null || x.key === rec.key) &&
                satisfies(rec.direction, x.value, m) &&
                checkThreshold(rec, x.value, md).ok,
            );
      return {
        key: rec.key,
        direction: rec.direction,
        old: rec.value,
        measured: m,
        suggested: m,
        approval: a ? { value: a.value, maintainer: a.maintainer, reference: a.reference } : null,
      };
    });
  const passWithUpdate = violated.length > 0 && violated.every((v) => v.measured !== null);
  return {
    violated,
    passWithUpdate,
    approved: passWithUpdate && violated.every((v) => v.approval),
  };
}
const NUM = '([-+]?\\d*\\.?\\d+(?:e[-+]?\\d+)?)';
/**
 * Budget of a timing test from its `expected` string (`mean_ms<=4`,
 * `ratio<=2`, `x>=1`), as a threshold record; null if unparseable.
 * @param {string} id @param {unknown} expected
 */
export function parseBudget(id, expected) {
  const m = String(expected ?? '').match(new RegExp(`^\\s*([\\w.]+)\\s*(<=|>=|=)\\s*${NUM}\\s*$`, 'i'));
  if (!m) return null;
  const direction = m[2] === '<=' ? 'max' : m[2] === '>=' ? 'min' : 'eq';
  return { test: id, key: m[1], value: Number(m[3]), baseline40a8639: Number(m[3]), direction };
}
/** `{k: v}` (or a metric string) as a `k=v` metric string. @param {unknown} m */
const metricString = (m) =>
  m && typeof m === 'object'
    ? Object.entries(m)
        .map(([k, v]) => `${k}=${v}`)
        .join(' ')
    : String(m ?? '');
/**
 * Budget check of one timing result (Req 6.5). An exceeded budget passes
 * only with an "Approved Threshold Updates" row for the test (and key) whose
 * new value the measured cost satisfies; `line` is the report's
 * "budget exceeded" line.
 * @param {string} id @param {{ pass: boolean, metrics?: unknown, expected?: unknown }} r @param {string} md
 */
export function budgetCheck(id, r, md) {
  const rec = parseBudget(id, r.expected);
  if (r.pass) return { exceeded: false, approved: false, budget: rec, measured: null, line: null };
  const g = rec ? gate(id, metricString(r.metrics), md, [/** @type {any} */ (rec)]) : null;
  const v = g?.violated[0];
  const measuredV = v?.measured ?? null;
  const approved = !!g?.approved;
  const op = rec?.direction === 'max' ? '>' : rec?.direction === 'min' ? '<' : '≠';
  const what =
    rec && measuredV !== null
      ? `${rec.key}=${measuredV} ${op} ${rec.value}`
      : `no measurement (expected ${String(r.expected ?? '-')})`;
  const tail = approved
    ? `approved Threshold_Update ${v.approval.value} by ${v.approval.maintainer}`
    : 'no approved Threshold_Update, baseline kept';
  return { exceeded: true, approved, budget: rec, measured: measuredV, line: `budget exceeded: ${id} ${what}; ${tail}` };
}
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
  const out = timings.filter((t) => t.budget?.exceeded && !t.budget.approved).map((t) => /** @type {string} */ (t.budget?.line));
  for (const id of BASELINE_PERF)
    if (registry.get(id)?.kind !== 'target') out.push(`${id} is not registered as a Target_Test`);
  for (const { reason } of thresholdViolations(records, md)) out.push(`threshold rule: ${reason}`);
  return out;
}
