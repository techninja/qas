/**
 * Baseline_Tests T1–T5 and T7–T11, ported from `scripts/validate.js` at
 * `40a8639` with the same logic. Limits come from `thresholds.js`. All are
 * Gate_Tests.
 *
 * Each case is `{id, name, kind, args, expected, check}`:
 * - `args` is the `qas_sim` argv (without `--config`). A multi-run case (T26)
 *   has a list of argvs.
 * - `check(stdout, stderr)` is pure and returns `{pass, metric, expected}`.
 *   For a multi-run case both parameters are arrays, one entry per run.
 * - `direct: true` marks a case whose argv is not a simulation (T3,
 *   `--pair-profile`), so it has no Matrix_Block; `fold.js` runs it directly.
 * The seed sweep and the Fidelity_Report can call `check` on the `output`
 * detail of a Matrix_Row.
 *
 * T3 differs from `40a8639` by approved definition updates (`thresholds.js`
 * `DEFINITIONS.T3`, `UPGRADE_TODO.md` "Approved Threshold Updates"). It is now
 * "O–H bond energetics": the kernel's two-atom H–O well depth and length
 * against `reference/realism.v1.json`. The high-temperature onset that T3
 * used to measure is the T26 Target_Test (`TARGETS`).
 *
 * T6 moved to `experiments.js` as a Matrix_Sweep-backed Gate_Test on the
 * `argon_water` scene (Req 12.2).
 * Helpers, T3, T26 and the case lists live in `baseline*.js` siblings and
 * are re-exported here.
 * @module scripts/validate/tests/baseline
 */
import { DEFAULT_CONFIG, registry as defaultRegistry } from '../registry.js';
import { failedResult, run as defaultRun, SimError } from '../harness.js';
import { WATER } from './baselineHelpers.js';
import {
  T26_FRAMES,
  T26_N_HI,
  T26_N_LO,
  T26_P,
  T26_PAIR,
  T26_RANGE,
  T26_TEMPS,
  brokeOH,
  expectedBreaks,
} from './baselineT26.js';
import { CASES_T1_T5 } from './baselineCasesT1T5.js';
import { CASES_T7_T11 } from './baselineCasesT7T11.js';
import { activeCase } from './baselineProposed.js';
export { refEntry, parseProfile, profileWell, band } from './baselineT3.js';
export {
  T26_TEMPS,
  T26_FRAMES,
  T26_PAIR,
  T26_N_BONDS,
  waterSym,
  brokeOH,
  T26_N_LO,
  T26_N_HI,
  expectedBreaks,
  onsetTemp,
  t26Params,
  T26_RANGE,
} from './baselineT26.js';

/** @typedef {{ pass: boolean, metric: string, expected: string }} CheckResult */
/** @typedef {{ id: string, name: string, kind?: 'gate' | 'target', args: string[] | string[][],
 *              expected: string, check: (stdout: any, stderr: any) => CheckResult,
 *              direct?: boolean }} BaselineCase */

/** Bind `check` so it can be called detached (`const { check } = c`). */
const bound = (/** @type {BaselineCase[]} */ cs) =>
  cs.map((c) => Object.freeze({ ...c, check: c.check.bind(c) }));

/** The cases as defined before any task 5.40 `definition` update. */
const OWN_CASES = bound([...CASES_T1_T5, ...CASES_T7_T11]);

/**
 * Cases in force: T5 and T9 take their proposed yield definition
 * (`baselineProposed.js`) once its `definition` row is approved; the fold
 * check, the Fidelity_Report and the seed sweep read this list.
 * @type {readonly BaselineCase[]}
 */
export const CASES = Object.freeze(OWN_CASES.map((c) => Object.freeze(activeCase(c))));
/**
 * The cases in force for the given `UPGRADE_TODO.md` text (`''`: the old
 * definitions of every test). @param {string} md
 * @returns {readonly BaselineCase[]}
 */
export const casesFor = (md) => OWN_CASES.map((c) => Object.freeze(activeCase(c, {}, md)));

/**
 * Target_Tests that reuse the Baseline_Test runner. T26 is the former T3
 * onset: lowest bath temperature whose `T26_FRAMES`-frame `water_cluster` run
 * has a BROKEN `--events` line for an `H-O` pair (H–H, O–O ignored). Expected:
 * no break below `T26_RANGE[0]` and a break by `T26_RANGE[1]` (Arrhenius,
 * `expectedBreaks` between `T26_N_LO` and `T26_N_HI`). With the reference
 * well that is ~4.8–9.4 kK, so "none" in 500–3500 K passes.
 * @type {readonly BaselineCase[]}
 */
export const TARGETS = bound([
  {
    id: 'T26',
    name: 'water-oh-onset',
    kind: 'target',
    temps: T26_TEMPS,
    args: T26_TEMPS.map((t) => [WATER, String(T26_FRAMES), '--bath', String(t), '--events']),
    expected: `first ${T26_PAIR} break ${T26_RANGE.map((t) => Math.round(t)).join('–')}K or none ≤ ${T26_TEMPS.at(-1)}K (${T26_FRAMES} frames, Arrhenius n=${T26_N_LO}…${T26_N_HI})`,
    /** @param {string[]} _stdouts @param {string[]} stderrs - One per temperature, in `temps` order. */
    check(_stdouts, stderrs) {
      const i = (stderrs ?? []).findIndex((s) => brokeOH(s));
      const k = i < 0 ? null : T26_TEMPS[i];
      const [lo, hi] = T26_RANGE;
      const pass = k === null ? T26_TEMPS.at(-1) < hi : k >= lo && k <= hi;
      const n = k === null ? null : expectedBreaks(k, T26_P);
      return {
        pass,
        metric: `first_break=${k ?? 'none'}K${n === null ? '' : ` n_expected=${n.toExponential(1)}`}`,
        expected: this.expected,
      };
    },
  },
]);

/** `args` plus `--config <name>` (default `baseline`). @param {string[]} args @param {string | null} [config] */
export const withConfig = (args, config) => [...args, '--config', config ?? DEFAULT_CONFIG];

/**
 * Run one case through the harness. A non-zero `qas_sim` exit in any of its
 * runs gives `failedResult` with that run's stderr.
 * @param {BaselineCase} c @param {{ config?: string | null }} [ctx]
 * @param {typeof defaultRun} [run]
 */
export async function runBaseline(c, ctx = {}, run = defaultRun) {
  const multi = Array.isArray(c.args[0]);
  const argvs = /** @type {string[][]} */ (multi ? c.args : [c.args]);
  try {
    const outs = await Promise.all(argvs.map((a) => run(withConfig(a, ctx.config))));
    const so = outs.map((o) => o.stdout),
      se = outs.map((o) => o.stderr);
    return multi ? c.check(so, se) : c.check(so[0], se[0]);
  } catch (e) {
    if (e instanceof SimError) return failedResult(e, c.expected);
    throw e;
  }
}

/** Register every case as a Gate_Test and `TARGETS` as Target_Tests. @param {{ test: Function }} [reg] */
export function register(reg = defaultRegistry) {
  // `--proposed` (measurement only) picks the proposed T5/T9 per run.
  for (const [i, c] of CASES.entries())
    reg.test({ ...c, kind: 'gate', run: (ctx) => runBaseline(ctx?.proposed ? activeCase(OWN_CASES[i], ctx) : c, ctx) });
  for (const c of TARGETS) reg.test({ ...c, kind: 'target', run: (ctx) => runBaseline(c, ctx) });
}

register();
