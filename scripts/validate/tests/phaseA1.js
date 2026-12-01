/**
 * Phase A Target_Tests T27–T29 (T24 is in `experimentsT24.js`, T30 in
 * `phaseA2.js`).
 *
 * Each test is a registry def (`scripts/validate/registry.js`); a
 * Matrix_Sweep-backed test reports per seed through `seedReport` of
 * `../phaseReport.js` (Req 8.2–8.4).
 *
 * - T27 (Req 11.2): the `oh_h2` Path_Profile barrier against
 *   `rxn.oh_h2.barrier` (20.50 kJ/mol, REF1) within Reference_Tolerance.
 * - T28 (Req 13.1, 13.2): `methane_burn_3d` (24 CH₄ + 48 O₂) over seeds
 *   +0..+5 for 20000 frames; CO₂ ≥ 12 and H₂O ≥ 24 (50 % of the
 *   stoichiometric 24 and 48) on every seed; CO and CH₄ reported.
 * - T29 (Req 13.3–13.5): `h2_cl2` (32 H₂ + 32 Cl₂, Photolysis of 8 Cl₂)
 *   over seeds +0..+5 for 20000 frames; HCl ≥ 32 (50 % of the
 *   stoichiometric 64) on every seed; the chain length (HCl per photolysed
 *   Cl₂) and the `cl_h2` and `h_cl2` Path_Profile barriers against their
 *   entries are reported. The barriers do not gate T29 (Req 13.4 sets the
 *   pass condition; Req 13.5 asks only for the report).
 *
 * The barrier is `barrier_nr_kj` when the CLI prints it (the non-relativistic
 * value without the spin–orbit term, Req 39.11), else `barrier_kj`, so the
 * REF1 comparisons stay unchanged under a spin–orbit preset.
 * @module scripts/validate/tests/phaseA1
 */
import { registry } from '../registry.js';
import { registerPhase } from '../registryPhase.js';
import { SimError, run as defaultRun, stderrDetail } from '../harness.js';
import { parsePathProfile } from '../parse.js';
import { bandOf, withinBand } from '../phaseReport.js';
import { refEntry } from './baselineT3.js';
import { withConfig } from './baseline.js';
import { block } from '../matrixTests.js';
import { SPARK_D, n } from './experimentsHelpers.js';
import { T29_DEF } from './reactionDefs.js';
import { checkYield, splitRows, useProposed, yieldBlocks } from './reactionYield.js';
/** Phase of this file's tests (default for a def without `phase`). */
export const PHASE = 'A';
/** Reference entry of each Path_Profile barrier check. */
export const BARRIER_REFS = Object.freeze({
  oh_h2: 'rxn.oh_h2.barrier',
  cl_h2: 'rxn.cl_h2.barrier',
  h_cl2: 'rxn.h_cl2.activation_energy',
});
const fmt = (/** @type {number | null} */ x) => (x === null ? 'n/a' : (+x.toPrecision(4)).toString());
/**
 * Run `qas_sim --path-profile <reaction> --config <ctx.config>` and parse it.
 * @param {string} reaction
 * @param {{ config?: string | null }} [ctx]
 * @param {typeof defaultRun} [run]
 * @returns {Promise<import('../parse.js').PathProfile>}
 */
export async function pathBarrier(reaction, ctx = {}, run = defaultRun) {
  const { stdout } = await run(withConfig(['--path-profile', reaction], ctx.config));
  return parsePathProfile(stdout);
}
/**
 * Compare a parsed Path_Profile's barrier with a reference entry.
 * @param {string} reaction
 * @param {import('../parse.js').PathProfile} p
 * @param {any} [entry] - Defaults to the entry of `BARRIER_REFS[reaction]`.
 */
export function checkBarrier(reaction, p, entry = refEntry(BARRIER_REFS[reaction])) {
  const band = bandOf(entry);
  const pass = p.barrier !== null && withinBand(p.barrier, band);
  const src = p.barrier_nr_kj !== null ? 'barrier_nr_kj' : 'barrier_kj';
  return {
    pass,
    metrics: {
      [`${reaction}_barrier_kj`]: p.barrier,
      ...(p.unconverged ? { unconverged: p.unconverged } : {}),
    },
    expected: { [entry.id]: band.text },
    detail: `${reaction} ${src}=${fmt(p.barrier)} ${p.reaction_nr_kj != null ? `reaction_nr_kj=${fmt(p.reaction_nr_kj)}` : `reaction_kj=${fmt(p.reaction_kj)}`} ref=${fmt(band.reference)} band=${band.text} → ${pass ? 'PASS' : 'FAIL'}`,
  };
}
/**
 * Run one Path_Profile and check its barrier; a non-zero exit is a failed result.
 * @param {string} reaction @param {{ config?: string | null }} [ctx] @param {typeof defaultRun} [run]
 */
export async function runBarrierCheck(reaction, ctx = {}, run = defaultRun) {
  try {
    return checkBarrier(reaction, await pathBarrier(reaction, ctx, run));
  } catch (e) {
    if (e instanceof SimError)
      return { pass: false, metrics: { exit: e.code }, expected: {}, detail: stderrDetail(e.stderr) };
    throw e;
  }
}
/** Seed offsets of T28. */
export const T28_SEEDS = ['+0', '+1', '+2', '+3', '+4', '+5'];
/** Frames of the T28 run (the ThermalPulse fires at frame SPARK_D). */
export const T28_FRAMES = 20000;
/** Per-seed minimum Product_Counts of T28: 50 % of 24 CO₂ and 48 H₂O. */
export const T28_NEED = Object.freeze({ CO2: 12, H2O: 24 });
/** Product_Counts reported by T28 without a threshold. */
export const T28_REPORT = Object.freeze(['CO', 'CH4']);
/**
 * T28 check: every seed's row must be `ok` with no overflow and meet each
 * `T28_NEED` count at the end of the run.
 * @param {Record<string, any>[]} rows
 */
export function checkT28(rows) {
  const runs = rows.filter((r) => r.block === 'run');
  const expected = { products: `CO2 >= ${T28_NEED.CO2}, H2O >= ${T28_NEED.H2O} on every seed at frame ${T28_FRAMES}` };
  if (!runs.length) return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  const keys = [...Object.keys(T28_NEED), ...T28_REPORT];
  /** @type {Record<string, string>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const got = Object.fromEntries(keys.map((k) => [k, n(r.products, k)]));
    const bad =
      r.status !== 'ok' || Number(r.overflow) > 0
        ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`
        : Object.entries(T28_NEED).filter(([k, v]) => got[k] < v).map(([k, v]) => `${k} ${got[k]} < ${v}`).join(', ');
    metrics[`seed ${r.seed}`] = keys.map((k) => `${k}:${got[k]}`).join(' ');
    return { pass: !bad, text: `seed ${r.seed}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[`seed ${r.seed}`]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  return { pass: passed === lines.length, metrics, expected, detail: lines.map((l) => l.text).join('\n  ') };
}
/** T28 definition: one block over the six seeds of `methane_burn_3d`. */
export const T28 = {
  id: 'T28',
  kind: /** @type {const} */ ('target'),
  name: 'methane combustion (methane_burn_3d)',
  expected_products: 'CO2, H2O',
  matrix: [block('run', { scene: 'methane_burn_3d', frames: T28_FRAMES, spark: SPARK_D, seed: T28_SEEDS })],
  check: checkT28,
};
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
  const expected = { products: `HCl >= ${T29_NEED_HCL} on every seed at frame ${T29_FRAMES}` };
  if (!runs.length) return { pass: false, metrics: {}, expected, detail: 'no Matrix_Row for block run' };
  /** @type {Record<string, string | number>} */
  const metrics = {};
  const lines = runs.map((r) => {
    const hcl = n(r.products, 'HCl');
    const chain = hcl / T29_PHOTOLYSED;
    const bad =
      r.status !== 'ok' || Number(r.overflow) > 0
        ? `status ${r.status}${r.error ? ` (${r.error})` : ''}, overflow ${r.overflow}`
        : hcl < T29_NEED_HCL ? `HCl ${hcl} < ${T29_NEED_HCL}` : '';
    metrics[`seed ${r.seed}`] = `HCl:${hcl} H2:${n(r.products, 'H2')} Cl2:${n(r.products, 'Cl2')} chain:${fmt(chain)}`;
    return { pass: !bad, chain, text: `seed ${r.seed}: ${bad ? `FAIL ${bad}` : 'PASS'} ${metrics[`seed ${r.seed}`]}` };
  });
  const passed = lines.filter((l) => l.pass).length;
  metrics.seeds = `${passed}/${lines.length}`;
  metrics.chain_length_mean = +(lines.reduce((a, l) => a + l.chain, 0) / lines.length).toPrecision(4);
  return { pass: passed === lines.length, metrics, expected, detail: lines.map((l) => l.text).join('\n  ') };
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
  const r = useProposed(T29_DEF, ctx, md) ? checkYield(T29_DEF, runs, ctls) : checkT29Products(rows);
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
  block('run', { scene: 'h2_cl2', frames: T29_FRAMES, spark: SPARK_D, seed: T29_SEEDS }),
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
/** @type {readonly import('../registry.js').TestDef[]} */
export const TESTS = Object.freeze([
  {
    id: 'T27',
    kind: 'target',
    name: 'OH + H₂ barrier (Path_Profile)',
    run: (ctx) => runBarrierCheck('oh_h2', ctx),
  },
  T28,
  T29,
]);
/** Register this file's tests in `reg`. @param {any} [reg] */
export const register = (reg = registry) => registerPhase(reg, TESTS, PHASE);
register();
