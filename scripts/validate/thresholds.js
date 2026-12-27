/**
 * Threshold records of the Validation_Suite and the strictness rule that
 * protects them (Req 6.1, 19.8).
 *
 * Each record is `{test, key, value, baseline40a8639, direction}`:
 * - `value` is the threshold the test applies today.
 * - `baseline40a8639` is the threshold at commit `40a8639`. It is frozen and
 *   must never be edited.
 * - `direction: 'min'` means the metric must be ≥ (or >) `value`, so a larger
 *   value is stricter. `'max'` is the reverse. `'eq'` allows no change.
 *
 * A value looser than `baseline40a8639` is accepted only if `UPGRADE_TODO.md`
 * has a matching row in an "Approved Threshold Updates" table (Req 19.8, 19.9);
 * that check is in `thresholdApprovals.js` (re-exported here).
 * @module scripts/validate/thresholds
 */
export {
  UPGRADE_TODO_PATH,
  APPROVAL_HEADING,
  isAtLeastAsStrict,
  parseApprovals,
  checkThreshold,
  thresholdViolations,
  readUpgradeTodo,
} from './thresholdApprovals.js';

/** @typedef {'min' | 'max' | 'eq'} Direction */
/** @typedef {{ test: string, key: string, value: number, baseline40a8639: number,
 *              direction: Direction, approval?: string, history?: boolean }} Threshold */
/** @typedef {{ test: string, key: string | null, old: number | null, value: number,
 *              reference: string, maintainer: string }} Approval */

export const DIRECTIONS = Object.freeze(['min', 'max', 'eq']);

/**
 * @param {string} test @param {string} key @param {number} v @param {Direction} direction
 * @returns {Threshold}
 */
const rec = (test, key, v, direction) =>
  Object.freeze({ test, key, value: v, baseline40a8639: v, direction });
/**
 * A frozen-history record: kept so the `40a8639` value stays on file, but no
 * current test reads it (`history: true`; Fidelity_Report gating skips it).
 * @param {string} test @param {string} key @param {number} v @param {Direction} direction
 */
const hist = (test, key, v, direction) =>
  Object.freeze({ ...rec(test, key, v, direction), history: true });

/** Baseline_Test thresholds, taken from `scripts/validate.js` at `40a8639`. */
export const THRESHOLDS = Object.freeze([
  rec('T1', 'bonds', 30, 'eq'),
  rec('T1', 'ke_ratio', 2.0, 'max'),
  rec('T1', 'breaks', 0, 'eq'),
  rec('T2', 'bonds', 25, 'min'),
  rec('T2', 'ke_ratio', 4.0, 'max'),
  // Frozen history only: T3 was the water dissociation onset (first BROKEN
  // event at 500…3500 K) until the 2026-11-23 energy-gate definition update
  // (`DEFINITIONS.T3`). The onset check is now the T26 Target_Test, whose
  // expected range comes from the reference O–H well, not from these records.
  hist('T3', 'first_break_k.min', 1500, 'min'),
  hist('T3', 'first_break_k.max', 3500, 'max'),
  rec('T4', 'bonds', 12, 'eq'),
  rec('T4', 'breaks', 0, 'eq'),
  rec('T5', 'oh', 4, 'min'),
  rec('T5', 'oo', 2, 'max'),
  // Frozen history only: the 40a8639 T6 check (`water_cluster` ke_ratio < 8)
  // was replaced by the `argon_water` no-Ar-bond Gate_Test (Req 12.2), whose
  // design pass rule has no KE threshold. No test reads this record.
  hist('T6', 'ke_ratio', 8.0, 'max'),
  rec('T7', 'mean_deg.min', 100, 'min'),
  rec('T7', 'mean_deg.max', 109, 'max'),
  rec('T7', 'sigma_deg', 25, 'max'),
  rec('T8', 'ratio_h.min', 0.7, 'min'),
  rec('T8', 'ratio_h.max', 1.5, 'max'),
  rec('T8', 'ratio_o.min', 0.7, 'min'),
  rec('T8', 'ratio_o.max', 1.5, 'max'),
  rec('T9', 'hf', 2, 'min'),
  rec('T9', 'ff', 2, 'max'),
  rec('T10', 'mean_deg.min', 105, 'min'),
  rec('T10', 'mean_deg.max', 114, 'max'),
  rec('T10', 'sigma_deg', 25, 'max'),
  rec('T11', 'oo', 6, 'eq'),
  rec('T11', 'ho', 9, 'min'),
]);

/**
 * Measurement definitions that changed without changing a threshold value.
 * Each has an "Approved Threshold Updates" row in `UPGRADE_TODO.md` with
 * `Key = definition`; the row's `Old` and `New` numbers are `old.frames` and
 * the first number of `value` below. `history` lists the earlier definitions.
 *
 * T3 history: at `40a8639` it was the water dissociation onset, the first
 * bath temperature (500…3500 K) with a BROKEN event of any pair within 300
 * frames. Approved 2026-11-23: only `H-O` breaks count, 2000 frames each.
 *
 * T3 now ("O–H bond energetics", approved 2026-11-23 by the project
 * maintainer): no simulation. `qas_sim --pair-profile H,O --config <preset>`
 * gives the pure two-atom H–O curve; D_e = −min U_eff (U_eff = −∫F dr from
 * 790 pm, the energy the dynamics feel) and r_e = argmin. Pass when neither
 * is a correction candidate (`metricsStats.isCorrectionCandidate`: |sim −
 * ref| ≤ uncertainty + `margin`·|ref|) against `refs.D` (`kind` D_e_mean: a
 * well depth with the ZPE added back, mean of the two H₂O bonds; the pair
 * well is a D_e, so the kinds match) and `refs.r` (`kind` r_e). The onset
 * check moved to the T26 Target_Test.
 */
export const DEFINITIONS = Object.freeze({
  T3: Object.freeze({
    key: 'definition',
    history: Object.freeze([
      Object.freeze({ frames: 300, pair: null, metric: 'first_break_k' }),
      Object.freeze({ frames: 2000, pair: 'H-O', metric: 'first_break_k' }),
    ]),
    old: Object.freeze({ frames: 2000, pair: 'H-O', metric: 'first_break_k' }),
    value: Object.freeze({
      margin: 0.05,
      pair: 'H-O',
      metric: 'pair_profile',
      refs: Object.freeze({ D: 'bond.H-O.D', r: 'h2o.r_oh' }),
    }),
  }),
});

/**
 * Threshold value for a test and key.
 * @param {string} test @param {string} key
 * @param {readonly Threshold[]} [records]
 * @returns {number}
 */
export function threshold(test, key, records = THRESHOLDS) {
  const r = records.find((t) => t.test === test && t.key === key);
  if (!r) throw new Error(`no threshold ${test}.${key}`);
  return r.value;
}
