/**
 * Phase A Target_Test T33, registered by `phaseA2.js` (its TESTS list);
 * split out to keep `phaseA2.js` within its line budget. This module
 * registers nothing itself.
 *
 * - T33 (Req 16.2, 16.3): `peroxide_hot_3d` (32 H₂O₂, 2400 pm, 2300 K
 *   bath, γ 0.005) over seeds +0..+5 for 6000 frames (9 ps). Per seed:
 *   H₂O₂ survival nT = the final `H2O2` Product_Count, n0 = 32; the
 *   first-order rate k = ln(n0/nT)/t from `firstOrderFromSurvival` (with
 *   its Garwood 95 % interval); H₂O and O₂ Product_Counts. A seed passes
 *   when k lies within Rate_Tolerance (factor 3) of the Troe k∞ entry
 *   `rxn.h2o2.k_inf` at the bath temperature and O₂ ≥ 1.
 *
 * The bath comes from the D5 rule (computation in the `scenes.rs` scene
 * comment): 2300 K lies above the entry's stated 500–1500 K range, where no
 * bath gives the 10 expected events in 9 ps. The reference is therefore
 * the same modified-Arrhenius form evaluated outside its range
 * (`t33Reference`), and the report says it is extrapolated.
 * @module scripts/validate/tests/phaseA2T33
 */
import { block } from '../matrixTests.js';
import { FRAME_FS } from '../metrics.js';
import { withinRateTolerance, RATE_TOLERANCE_FACTOR } from '../metricsStats.js';
import { firstOrderFromSurvival } from '../rates/estimator.js';
import { refEntry } from './baselineT3.js';
import { n } from './experimentsHelpers.js';
/** Seed offsets of T33. */
export const T33_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T33 run (design Phase A table). */
export const T33_FRAMES = 6000;
/** Bath temperature of `peroxide_hot_3d` (K), from the D5 rule. */
export const T33_BATH_K = 2300;
/** H₂O₂ molecules at load. */
export const T33_N0 = 32;
/** Minimum O₂ per seed (Req 16.3). */
export const T33_NEED_O2 = 1;
/** Reference_Dataset entry of the rate. */
export const T33_REF_ID = 'rxn.h2o2.k_inf';
const fmt = (/** @type {number} */ x) => (Number.isFinite(x) ? x.toExponential(2) : String(x));
/**
 * Troe k∞ at `T`: the entry's modified-Arrhenius form, evaluated without the
 * range check. `extrapolated` is true when `T` lies outside [T_min, T_max].
 * @param {any} entry @param {number} [T]
 */
export function t33Reference(entry, T = T33_BATH_K) {
  const a = entry.arrhenius;
  const k = a.A * (T / (a.T_ref_K ?? 298)) ** a.n * Math.exp(-a.Ea_over_R_K / T);
  return { k, T, extrapolated: T < a.T_min || T > a.T_max, range: [a.T_min, a.T_max] };
}
/**
 * T33 metrics of one row: survival, rate with interval, H₂O and O₂.
 * @param {Record<string, any>} row
 */
export function t33Metrics(row, frames = T33_FRAMES) {
  const nT = Math.min(n(row.products, 'H2O2'), T33_N0);
  const rate = firstOrderFromSurvival({ n0: T33_N0, nT, timeFs: frames * FRAME_FS });
  return { nT, rate, H2O: n(row.products, 'H2O'), O2: n(row.products, 'O2') };
}
/**
 * T33 check: every seed's row must be `ok` with no overflow, have k within
 * Rate_Tolerance of the reference, and O₂ ≥ 1.
 * @param {Record<string, any>[]} rows
 * @param {any} [entry] - `rxn.h2o2.k_inf` (default: read from the dataset).
 */
export function checkT33(rows, entry = refEntry(T33_REF_ID)) {
  const ref = t33Reference(entry);
  const where = ref.extrapolated ? `, extrapolated beyond ${ref.range[0]}–${ref.range[1]} K` : '';
  const expected = {
    [T33_REF_ID]: `k within ×/÷${RATE_TOLERANCE_FACTOR} of ${fmt(ref.k)} s^-1 at ${ref.T} K${where}`,
    O2: `>= ${T33_NEED_O2} on every seed at frame ${T33_FRAMES}`,
  };
  const runs = rows.filter((r) => r.block === 'run');
  if (!runs.length)
    return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const key = `seed ${r.seed}`;
    if (r.status !== 'ok' || Number(r.overflow) > 0) {
      metrics[key] = 'n/a';
      return {
        pass: false,
        text: `${key}: FAIL status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`,
      };
    }
    const m = t33Metrics(r);
    const bad = [
      !withinRateTolerance(m.rate.k, ref.k) &&
        `k ${fmt(m.rate.k)} outside ×/÷${RATE_TOLERANCE_FACTOR} of ${fmt(ref.k)}`,
      m.O2 < T33_NEED_O2 && `O2 ${m.O2} < ${T33_NEED_O2}`,
    ]
      .filter(Boolean)
      .join(', ');
    const ratio = m.rate.k / ref.k;
    metrics[key] =
      `H2O2:${m.nT}/${T33_N0} k:${fmt(m.rate.k)} s^-1 [${fmt(m.rate.ci[0])}, ${fmt(m.rate.ci[1])}] ` +
      `k/k_ref:${Number.isFinite(ratio) ? ratio.toFixed(2) : ratio} H2O:${m.H2O} O2:${m.O2}` +
      (Number.isFinite(Number(r.t_mean_k)) ? ` T_mean:${Number(r.t_mean_k).toFixed(0)} K` : '');
    return { pass: !bad, text: `${key}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[key]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  metrics.k_ref = `${fmt(ref.k)} s^-1 at ${ref.T} K${where}`;
  return {
    pass: passed === lines.length,
    metrics,
    expected,
    detail: lines.map((l) => l.text).join('\n  '),
  };
}
/** T33 definition: one block over the six seeds of `peroxide_hot_3d`. */
export const T33 = {
  id: 'T33',
  kind: /** @type {const} */ ('target'),
  name: 'hot H₂O₂ decomposition rate (peroxide_hot_3d)',
  expected_products: 'H2O, O2',
  matrix: [block('run', { scene: 'peroxide_hot_3d', frames: T33_FRAMES, seed: T33_SEEDS })],
  check: (/** @type {Record<string, any>[]} */ rows) => checkT33(rows),
};
