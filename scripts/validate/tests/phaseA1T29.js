/** Phase A Target_Test T29 split from phaseA1.js. */
import { block } from '../matrixTests.js';
import { SPARK_D, n } from './experimentsHelpers.js';
import { T29_DEF } from './reactionDefs.js';
import { checkYield, splitRows, useProposed, yieldBlocks } from './reactionYield.js';
import { run as defaultRun } from '../harness.js';
import { fmt, runBarrierCheck } from './phaseA1Barriers.js';

/** Seed offsets of T29. */
export const T29_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T29 run (the Photolysis fires at frame SPARK_D). */
export const T29_FRAMES = 20000;
/** Per-seed minimum HCl count of T29: 50 % of the stoichiometric 64. */
export const T29_NEED_HCL = 32;
/** Cl₂ pairs the `h2_cl2` Photolysis breaks (its `count`; 32 Cl₂ present). */
export const T29_PHOTOLYSED = 8;
/** Path_Profile barriers T29 reports (without gating). */
export const T29_BARRIERS = Object.freeze(['cl_h2', 'h_cl2']);
/**
 * T29 product check: every seed's row must be `ok` with no overflow and have
 * HCl ≥ `T29_NEED_HCL`; the chain length HCl / `T29_PHOTOLYSED` is reported.
 * @param {Record<string, any>[]} rows
 */
export function checkT29Products(rows) {
  const runs = rows.filter((r) => r.block === 'run');
  const expected = {
    products: `HCl >= ${T29_NEED_HCL} on every seed at frame ${T29_FRAMES}`,
  };
  if (!runs.length)
    return {
      pass: false,
      metrics: {},
      expected,
      detail: 'no Matrix_Row for block run',
    };
  /** @type {Record<string, string | number>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const hcl = n(r.products, 'HCl');
    const chain = hcl / T29_PHOTOLYSED;
    const bad =
      r.status !== 'ok' || Number(r.overflow) > 0
        ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`
        : hcl < T29_NEED_HCL
          ? `HCl ${hcl} < ${T29_NEED_HCL}`
          : '';
    metrics[`seed ${r.seed}`] =
      `HCl:${hcl} H2:${n(r.products, 'H2')} Cl2:${n(r.products, 'Cl2')} chain:${fmt(chain)}`;
    return {
      pass: !bad,
      chain,
      text: `seed ${r.seed}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[`seed ${r.seed}`]}`,
    };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  metrics.chain_length_mean = +(lines.reduce((a, l) => a + l.chain, 0) / lines.length).toPrecision(
    4,
  );
  return {
    pass: passed === lines.length,
    metrics,
    expected,
    detail: lines.map((l) => l.text).join('\n  '),
  };
}
/**
 * T29 check: the product check sets the pass status; the `cl_h2` and `h_cl2`
 * barriers under `ctx.config` are added to the metrics and detail with their
 * own in-band status.
 * @param {Record<string, any>[]} rows
 * @param {{ config?: string | null, proposed?: boolean }} [ctx]
 * @param {typeof defaultRun} [run]
 * @param {string} [md] - Text of `UPGRADE_TODO.md` (default: the repo file).
 */
export async function checkT29(rows, ctx = {}, run = defaultRun, md = undefined) {
  // The proposed task 5.40 definition (`reactionDefs.js` `T29_DEF`) once approved.
  const { runs, ctls } = splitRows(rows);
  const r = useProposed(T29_DEF, ctx, md)
    ? checkYield(T29_DEF, runs, ctls)
    : checkT29Products(rows);
  const barriers = [];
  for (const id of T29_BARRIERS) barriers.push(await runBarrierCheck(id, ctx, run));
  for (const b of barriers) {
    Object.assign(r.metrics, b.metrics);
    Object.assign(r.expected, b.expected);
  }
  const notes = barriers.map((b) => `${b.detail} (reported, not gating)`);
  return { ...r, detail: [r.detail, ...notes].join('\n  ') };
}
/** Matrix of the T29 definition in force today: one block over the six seeds of `h2_cl2`. */
export const T29_MATRIX = Object.freeze([
  block('run', {
    scene: 'h2_cl2',
    frames: T29_FRAMES,
    spark: SPARK_D,
    seed: T29_SEEDS,
  }),
]);
/** T29 definition; the proposed one (`T29_DEF`) applies once approved or under `--proposed`. */
export const T29 = {
  id: 'T29',
  kind: /** @type {const} */ ('target'),
  name: 'H₂ + Cl₂ photochemical chain (h2_cl2)',
  expected_products: 'HCl',
  /** @param {{ proposed?: boolean }} [ctx] @param {string} [md] */
  matrix: (ctx, md) => (useProposed(T29_DEF, ctx, md) ? yieldBlocks(T29_DEF) : T29_MATRIX),
  check: (/** @type {Record<string, any>[]} */ rows, /** @type {any} */ ctx) => checkT29(rows, ctx),
};
