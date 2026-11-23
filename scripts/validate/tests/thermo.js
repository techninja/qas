/**
 * Thermodynamics Target_Tests T15 and T16 (Req 11.6, 11.7), backed by
 * Matrix_Sweep blocks (Req 22.29).
 *
 * - T15: `water_cluster`, 1000 frames, γ = 0. Pass when `etot_drift_max`
 *   (max over frames of |E(t) − E(0)| / |E(0)|, a relative value) ≤ 0.02.
 * - T16: `water_cluster`, 600 frames, bath 298 K, `obs_window: [200, 600]`.
 *   Pass when `t_mean_k` over the window is within 15% of T_bath.
 *
 * Either test fails when the row reports `overflow > 0` or the metric is
 * missing.
 * @module scripts/validate/tests/thermo
 */
import { registry as defaultRegistry } from '../registry.js';
/** @typedef {Record<string, any>} Row */
export const SCENE = 'water_cluster';
export const T15_FRAMES = 1000;
export const T15_MAX_DRIFT = 0.02;
export const T16_FRAMES = 600;
export const T16_BATH_K = 298;
export const T16_WINDOW = /** @type {[number, number]} */ ([200, 600]);
export const T16_TOLERANCE = 0.15;
/** Finite number of `v`, or null (`null`, `''`, and non-numbers are null). @param {unknown} v */
const num = (v) =>
  v === null || v === undefined || v === '' ? null : Number.isFinite(+v) ? +v : null;
/**
 * The single row of `rows`, or a failed result if there is not exactly one,
 * or if it overflowed.
 * @param {Row[]} rows @param {string} expected
 * @returns {{ row: Row } | { fail: { pass: false, metrics: object, expected: string, detail: string } }}
 */
function oneRow(rows, expected) {
  if (rows.length !== 1)
    return {
      fail: {
        pass: false,
        metrics: { rows: rows.length },
        expected,
        detail: `expected 1 Matrix_Row, got ${rows.length}`,
      },
    };
  const [row] = rows;
  const overflow = num(row.overflow) ?? 0;
  if (overflow > 0)
    return {
      fail: {
        pass: false,
        metrics: { overflow },
        expected,
        detail: `cell list overflow=${overflow}`,
      },
    };
  return { row };
}
/** T15 check: relative energy drift ≤ 0.02. @param {Row[]} rows */
export function checkT15(rows) {
  const expected = `etot_drift_max<=${T15_MAX_DRIFT}`;
  const r = oneRow(rows, expected);
  if ('fail' in r) return r.fail;
  const drift = num(r.row.etot_drift_max);
  if (drift === null) return { pass: false, metrics: { summary: 'no etot_drift_max' }, expected };
  const metrics = {
    etot_drift_max: drift,
    etot0_kj: num(r.row.etot0_kj),
    etot_final_kj: num(r.row.etot_final_kj),
  };
  return { pass: drift <= T15_MAX_DRIFT, metrics, expected };
}
/** T16 check: mean T over the window within 15% of T_bath. @param {Row[]} rows */
export function checkT16(rows) {
  const lo = T16_BATH_K * (1 - T16_TOLERANCE),
    hi = T16_BATH_K * (1 + T16_TOLERANCE);
  const expected = `t_mean_k ${+lo.toFixed(1)}–${+hi.toFixed(1)} (±${T16_TOLERANCE * 100}% of ${T16_BATH_K})`;
  const r = oneRow(rows, expected);
  if ('fail' in r) return r.fail;
  const t = num(r.row.t_mean_k);
  if (t === null) return { pass: false, metrics: { summary: 'no t_mean_k' }, expected };
  const rel = Math.abs(t - T16_BATH_K) / T16_BATH_K;
  return { pass: rel <= T16_TOLERANCE, metrics: { t_mean_k: t, rel_err: rel }, expected };
}
/** Register T15 and T16 as Target_Tests. @param {{ test: Function }} [reg] */
export function register(reg = defaultRegistry) {
  reg.test({
    id: 'T15',
    name: 'energy-conservation',
    kind: 'target',
    matrix: [{ id: 'drift', axes: { scene: [SCENE], frames: [T15_FRAMES], gamma: [0] } }],
    check: checkT15,
  });
  reg.test({
    id: 'T16',
    name: 'thermostat-mean-T',
    kind: 'target',
    matrix: [
      {
        id: 'bath',
        axes: { scene: [SCENE], frames: [T16_FRAMES], bath: [T16_BATH_K] },
        obs_window: T16_WINDOW,
      },
    ],
    check: checkT16,
  });
}
register();
