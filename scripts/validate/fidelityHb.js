/**
 * Water-dimer metrics of the `hb` Fidelity_Report (task 5.31, B-HB; G39).
 * No Matrix_Sweep: each variant relaxes `water_dimer` and `mol_h2o` once
 * (`qas_sim <scene> --relax --config <preset>`, the T44 runs) and the metrics
 * are T44's D_e = 2·E(monomer) − E(dimer) against `water_dimer.D_e` and the
 * relaxed O···O distance against `water_dimer.R_OO`. An unconverged relax
 * gives no value (error 1), as T44 fails it.
 *
 * The definitions have `block: null` and `compute(rows, preset)` like the
 * `leps` barrier metrics (`fidelityLeps.js`), so `measure` treats them as
 * `extra` metrics.
 * @module scripts/validate/fidelityHb
 */
import { run as defaultRun } from './harness.js';
import { checkT44, relaxScene, T44_DE_REF, T44_R_OO_REF } from './tests/phaseB.js';
/**
 * Relax the dimer and monomer under both presets and return the metric definitions.
 * @param {string[]} presets - [baseline, candidate].
 * @param {typeof defaultRun} [run]
 */
export async function hbMetrics(presets, run = defaultRun) {
  /** @type {Record<string, { de: number | null, r: number | null }>} */
  const got = {};
  for (const p of presets) {
    const ctx = { config: p };
    const t = checkT44(
      await relaxScene('water_dimer', ctx, run),
      await relaxScene('mol_h2o', ctx, run),
    );
    const conv = t.metrics.converged === true;
    got[p] = { de: conv ? t.metrics.D_e_kj : null, r: conv ? t.metrics.R_OO_pm : null };
  }
  return [
    { id: 'hb.dimer.D_e', ref: T44_DE_REF, key: 'de' },
    { id: 'hb.dimer.R_OO', ref: T44_R_OO_REF, key: 'r' },
  ].map(({ id, ref, key }) => ({
    id,
    ref,
    block: null,
    compute: (/** @type {any} */ _rows, /** @type {string} */ preset) =>
      got[preset]?.[/** @type {'de' | 'r'} */ (key)] ?? null,
  }));
}
