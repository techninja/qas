/**
 * Threshold_Update approval gating of a failing Baseline_Test (split from
 * fidelityTests.js; see that module for the rules).
 * @module scripts/validate/fidelityGate
 */
import { checkThreshold, parseApprovals, THRESHOLDS } from './thresholds.js';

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
