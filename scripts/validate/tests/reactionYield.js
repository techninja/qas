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
import { n } from './experimentsHelpers.js';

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
export const definitionApproved = (/** @type {string} */ md, /** @type {string} */ id, /** @type {number} */ value) =>
  parseApprovals(md).some((a) => a.test === id && a.key === 'definition' && a.value === value);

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
  return integrate({ steps, counts, volumePm3, T: def.bath, timePs: windowPs(def) }).counts[def.product] ?? 0;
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
  const axes = { scene: def.scene, frames: def.spark + def.frames, bath: def.bath, seed: [...YIELD_SEEDS] };
  const run = block(`${prefix}run`, { ...axes, spark: def.spark, ...(def.photon ? { photon: def.photon } : {}) });
  return def.control ? [run, block(`${prefix}ctl`, { ...axes, spark: 'off' })] : [run];
}

/** `{k: v}` as `k:v` words. @param {Record<string, number>} m */
const words = (m) => Object.entries(m ?? {}).map(([k, v]) => `${k}:${v}`).join(' ');
const bad = (/** @type {Record<string, any>} */ r) =>
  r.status !== 'ok' || Number(r.overflow) > 0 ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}` : '';

/**
 * Check one definition: Σ product over the `runs` ≥ floor, every run `ok`,
 * and with `control: 'gate'` every `ctls` row keeps the initial reactant
 * counts (`'report'`: the same count, reported, not gating).
 * @param {YieldDef} def @param {Record<string, any>[]} runs @param {Record<string, any>[]} [ctls]
 */
export function checkYield(def, runs, ctls = []) {
  const { lambda, range, floor } = expectation(def);
  const p = def.product;
  const counts = runs.map((r) => n(r.products, p));
  const total = counts.reduce((a, b) => a + b, 0);
  const errs = [...runs, ...ctls].map(bad).filter(Boolean);
  const intact = (/** @type {Record<string, any>} */ r) =>
    Object.entries(def.reactants).every(([k, v]) => n(r.products, k) === v);
  const ctlOk = ctls.filter(intact).length;
  const gating = def.control === 'gate';
  const missing = runs.length !== YIELD_SEEDS.length || (def.control && ctls.length !== YIELD_SEEDS.length);
  const yieldOk = total >= floor;
  const pass = !missing && !errs.length && yieldOk && (!gating || ctlOk === ctls.length);
  /** @type {Record<string, unknown>} */
  const metrics = {
    [`${p}_per_seed`]: counts.join(','),
    [`${p}_total`]: total,
    floor,
    expected_total: +lambda.toPrecision(4),
    yield_ratio: lambda > 0 ? +(total / lambda).toPrecision(3) : null,
    [`${p}_per_photolysed`]: +(total / (YIELD_SEEDS.length * def.photolysed)).toPrecision(3),
  };
  if (def.control) {
    metrics.control_intact = `${ctlOk}/${ctls.length}`;
    metrics[`control_${p}`] = ctls.map((r) => n(r.products, p)).join(',');
  }
  const note = gating ? '' : ' (reported, not gating)';
  const expected = {
    [p]: `Σ over seeds ${YIELD_SEEDS.join(',')} ≥ ${floor} (mechanism ${lambda.toFixed(1)}, 95% ${range.join('–')}) ${def.frames} frames after ignition at ${def.bath} K`,
    ...(def.control ? { control: `no ignition: ${words(def.reactants)} on every seed${note}` } : {}),
  };
  const lines = runs.map((r, i) => `${def.scene} seed ${r.seed}: ${p} ${counts[i]} {${words(r.products)}}`);
  for (const r of ctls)
    lines.push(`${def.scene} no ignition${note} seed ${r.seed}: ${intact(r) ? 'intact' : 'REACTED'} {${words(r.products)}}`);
  const why = [missing && 'missing rows', ...errs, !yieldOk && `${p} ${total} < ${floor}`,
    gating && ctlOk < ctls.length && `no-ignition reactants lost on ${ctls.length - ctlOk} seed(s)`].filter(Boolean);
  return { pass, metrics, expected, detail: [why.length ? `FAIL ${why.join('; ')}` : 'PASS', ...lines].join('\n  ') };
}

/**
 * Rows of a matrix-backed definition by block id (`run`, `ctl`), seed order.
 * @param {Record<string, any>[]} rows @param {string} [prefix] - Block id prefix (e.g. `k3d_`).
 */
export function splitRows(rows, prefix = '') {
  const of = (/** @type {string} */ id) =>
    rows.filter((r) => r.block === `${prefix}${id}`).sort((a, b) => Number(a.seed) - Number(b.seed));
  return { runs: of('run'), ctls: of('ctl') };
}
