/**
 * Path_Profile metrics of the `so` Fidelity_Report (task 3.22, Req 2.2,
 * 39.10, 39.11). No Matrix_Sweep: each variant runs `qas_sim --path-profile
 * <reaction> --config <preset>` once per T66 reaction.
 *
 * Both variants are measured against the same entries, so the score compares
 * like with like:
 * - `so.<r>.barrier` / `so.<r>.reaction`: the full potential (`barrier_kj`,
 *   `reaction_kj`, spin–orbit term included when the preset has it) against
 *   the REF2 entries `rxn.<r>.barrier_so` / `rxn.<r>.reaction_energy_so`
 *   (T66). Under a preset without the term the full value is the
 *   non-relativistic one, i.e. what the kernel shows experiments today.
 * - `so.<r>.barrier_nr`: the non-relativistic barrier (`barrier_nr_kj`, else
 *   `barrier_kj`) against the REF1 `rxn.<r>.barrier` (T27/T29 convention).
 * Definitions have `block: null` and `compute(rows, preset)` like `leps`.
 * @module scripts/validate/fidelitySo
 */
import { run as defaultRun } from './harness.js';
import { pathBarrier } from './tests/phaseA1.js';
/** Reactions of the `so` report (the T66 set). */
export const SO_REACTIONS = Object.freeze(['oh_h2', 'cl_h2', 'o_h2']);
/** Metric suffix → [Path_Profile field, reference id of reaction r]. */
const PARTS = Object.freeze({
  barrier: ['barrier_kj', (/** @type {string} */ r) => `rxn.${r}.barrier_so`],
  reaction: ['reaction_kj', (/** @type {string} */ r) => `rxn.${r}.reaction_energy_so`],
  barrier_nr: ['barrier', (/** @type {string} */ r) => `rxn.${r}.barrier`],
});
/**
 * Run the Path_Profiles of both presets and return the metric definitions.
 * @param {string[]} presets - [baseline, candidate].
 * @param {typeof defaultRun} [run]
 */
export async function soMetrics(presets, run = defaultRun) {
  /** @type {Record<string, Record<string, any>>} */
  const prof = {};
  for (const r of SO_REACTIONS) {
    prof[r] = {};
    for (const p of presets) prof[r][p] = await pathBarrier(r, { config: p }, run);
  }
  return SO_REACTIONS.flatMap((r) =>
    Object.entries(PARTS).map(([k, [field, ref]]) => ({
      id: `so.${r}.${k}`,
      ref: ref(r),
      block: null,
      compute: (/** @type {any} */ _rows, /** @type {string} */ preset) =>
        prof[r][preset]?.[field] ?? null,
    })),
  );
}
