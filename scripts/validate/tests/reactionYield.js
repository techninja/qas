/**
 * Product-yield definitions of the reaction tests for a conservative surface
 * (realism-expansion task 5.40, docs/test-redefinition.md). A definition
 * runs a scene with its ignition at a bath temperature over seeds +0..+5 and
 * compares the product molecules summed over the seeds with the Poisson
 * floor of the count that a sourced mechanism expects (`rates/mechanism.js`,
 * `rates/sourcedMechanisms.js`): a kernel whose kinetics match the
 * mechanism falls below the floor with probability ≤ `ALPHA`. Where the old
 * 3D-LEPS block reacts without ignition, a no-ignition block must keep every
 * reactant molecule on every seed (the T4 check at the new conditions,
 * `control: 'gate'`); elsewhere the same block may run for the record only
 * (`control: 'report'`).
 *
 * A definition applies only while its `definition` row (New = its window in
 * frames) is in "Approved Threshold Updates" of `UPGRADE_TODO.md` (Req 2.5,
 * 12.4), or under the measurement-only `--proposed` switch.
 * @module scripts/validate/tests/reactionYield
 */
import { block } from '../matrixTests.js';
import { FRAME_FS } from '../metrics.js';
import { parseApprovals, readUpgradeTodo } from '../thresholdApprovals.js';
import { integrate, poissonFloor, poissonRange } from '../rates/mechanism.js';

/** Seed offsets of every yield definition. */
export const YIELD_SEEDS = Object.freeze(['+0', '+1', '+2', '+3', '+4', '+5']);
/** Probability that a kernel matching the mechanism fails the floor. */
export const ALPHA = 0.01;

/**
 * @typedef {object} YieldDef
 * @property {string} id - Test id.
 * @property {string} scene
 * @property {number} bath - Bath temperature, K (run setting).
 * @property {number} spark - Ignition frame.
 * @property {number} frames - Window after the ignition, frames (the approval value).
 * @property {number} [photon] - Photon energy override, kJ/mol.
 * @property {string} product - Product formula counted as molecules.
 * @property {Record<string, number>} reactants - Initial reactant molecules.
 * @property {false | 'gate' | 'report'} control - No-ignition reactant block:
 *   none, part of the verdict, or run and reported only.
 * @property {number} photolysed - X₂ molecules the ignition breaks per seed.
 * @property {{ steps: import('../rates/mechanism.js').Step[], counts: Record<string, number>,
 *              volumePm3: number }} mech - Counts just after the ignition.
 */

/** True when "Approved Threshold Updates" holds the `definition` row of `id` with New = `value`. */
export const definitionApproved = (
  /** @type {string} */ md,
  /** @type {string} */ id,
  /** @type {number} */ value,
) => parseApprovals(md).some((a) => a.test === id && a.key === 'definition' && a.value === value);

/**
 * Apply the proposed definition: `ctx.proposed` (measurement only) or an approved row.
 * @param {YieldDef} def @param {{ proposed?: boolean }} [ctx] @param {string} [md]
 */
export const useProposed = (def, ctx = {}, md = readUpgradeTodo()) =>
  ctx?.proposed === true || definitionApproved(md, def.id, def.frames);

/** Window in ps. @param {YieldDef} def */
export const windowPs = (def) => (def.frames * FRAME_FS) / 1000;

/** Expected product molecules per seed from the mechanism at the bath temperature. @param {YieldDef} def */
export function expectedPerSeed(def) {
  const { steps, counts, volumePm3 } = def.mech;
  return (
    integrate({ steps, counts, volumePm3, T: def.bath, timePs: windowPs(def) }).counts[
      def.product
    ] ?? 0
  );
}

/** @type {WeakMap<YieldDef, { lambda: number, range: number[], floor: number }>} */
const memo = new WeakMap();
/** Expected sum over the seeds, its central 95 % range and the `ALPHA` floor (memoised). @param {YieldDef} def */
export function expectation(def) {
  let e = memo.get(def);
  if (!e) {
    const lambda = YIELD_SEEDS.length * expectedPerSeed(def);
    e = { lambda, range: poissonRange(lambda), floor: poissonFloor(lambda, ALPHA) };
    memo.set(def, e);
  }
  return e;
}

/**
 * Matrix_Blocks of a definition: `<prefix>run` (ignited) and, with `control`,
 * `<prefix>ctl` (no ignition). @param {YieldDef} def @param {string} [prefix]
 */
export function yieldBlocks(def, prefix = '') {
  const axes = {
    scene: def.scene,
    frames: def.spark + def.frames,
    bath: def.bath,
    seed: [...YIELD_SEEDS],
  };
  const run = block(`${prefix}run`, {
    ...axes,
    spark: def.spark,
    ...(def.photon ? { photon: def.photon } : {}),
  });
  return def.control ? [run, block(`${prefix}ctl`, { ...axes, spark: 'off' })] : [run];
}
export { checkYield, splitRows } from './reactionYieldCheck.js';
