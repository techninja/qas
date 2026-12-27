/**
 * Path_Profile barrier metrics of the `leps` Fidelity_Report (task 3.5,
 * Req 2.2, 12.2). No Matrix_Sweep: each variant runs `qas_sim --path-profile
 * <reaction> --config <preset>` once per reaction (a few ms each) and the
 * metric is the printed barrier (`barrier_nr_kj` when present, else
 * `barrier_kj`, as in T27) against the reaction's REF1 `rxn.<id>.barrier`.
 *
 * The definitions have `block: null` and `compute(rows, preset)` like the
 * `bond_table` pair metrics (`fidelityTable.js`), so `measure` treats them as
 * `extra` metrics; the profiles are run before the sweep by `lepsMetrics`.
 * @module scripts/validate/fidelityLeps
 */
import { run as defaultRun } from './harness.js';
import { pathBarrier } from './tests/phaseA1.js';
/** Reactions whose barriers the LEPS Sato parameters can move. */
export const LEPS_REACTIONS = Object.freeze(['oh_h2', 'h_h2', 'o_h2']);
/**
 * Run the Path_Profiles of both presets and return the metric definitions.
 * @param {string[]} presets - [baseline, candidate].
 * @param {typeof defaultRun} [run]
 */
export async function lepsMetrics(presets, run = defaultRun) {
  /** @type {Record<string, Record<string, number | null>>} */
  const barriers = {};
  for (const r of LEPS_REACTIONS) {
    barriers[r] = {};
    for (const p of presets) barriers[r][p] = (await pathBarrier(r, { config: p }, run)).barrier;
  }
  return LEPS_REACTIONS.map((r) => ({
    id: `leps.${r}.barrier`,
    ref: `rxn.${r}.barrier`,
    block: null,
    compute: (/** @type {any} */ _rows, /** @type {string} */ preset) =>
      barriers[r][preset] ?? null,
  }));
}
