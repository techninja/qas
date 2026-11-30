/**
 * `--phase A|B|C|D` part of the Fidelity_Report (Req 2.2, 6.3–6.5).
 *
 * - Target_Tests of the phase: every registered test whose `phase` field is
 *   (or contains) the phase letter. The phase registry files
 *   (`PHASE_MODULES`) are imported first; a file that does not exist yet is
 *   skipped and listed in `missingModules`. Matrix-backed tests add their
 *   blocks to the report's one Matrix_Sweep with `preset: [baseline,
 *   candidate]` under the wire id `phase_<id>.<block>`; their `check` runs
 *   per variant. Run tests (no matrix) run once per variant after the sweep.
 * - Seed_Sweep: the `grid_fill` seed-sweep blocks of `realismSeeds.js`
 *   (catalog seed +0..+5) on both variants, wire id `SEED.<test>`.
 * - Timings: T22, T25, T48, T53 (`BENCH_IDS`) run one at a time as
 *   single-process `--bench` runs (their registered `run`) for the
 *   Candidate_Variant, after the sweep. A bench id that is not registered is
 *   listed as `not registered` and does not block.
 * - Phase B only: `chargeModelBench`, the T48 table `.check/t534/bench.json`
 *   (`baseline`, `sqe-dsf`, `eeqbc-dsf`; `fidelityBench.js`, task 5.34.5),
 *   read after the timings. Reported, not blocking.
 *
 * Phase Target_Tests and the Seed_Sweep are reported, not blocking (a
 * Target_Test does not affect the verdict). Blocking lines come from
 * `fidelityGate.phaseBlockers`: exceeded budgets without an approved
 * Threshold_Update, T22/T25 no longer Target_Tests, and Baseline_Test
 * thresholds looser than their start values.
 * @module scripts/validate/fidelityPhase
 */
import { registry as defaultRegistry } from './registry.js';
import { resolveMatrix } from './registryRun.js';
import { rowsOfTest } from './matrixTests.js';
import { DEFAULT_SEEDS, seedBlocks } from './tests/realismSeeds.js';
import { seedResults } from './tests/realismSeedCheck.js';
import { budgetCheck, phaseBlockers } from './fidelityGate.js';
import { loadChargeModelBench } from './fidelityBench.js';
export { PHASES } from './fidelityPlan.js';
/** Registry files of each phase (task 1.20 scaffolds them). */
export const PHASE_MODULES = Object.freeze({
  A: ['phaseA1.js', 'phaseA2.js', 'phaseA3.js', 'phaseA4.js'],
  B: ['phaseB.js', 'phaseB2.js'],
  C: ['phaseC.js'],
  D: ['phaseD.js'],
});
/** Single-process timing tests (Req 6.3, 6.4). */
export const BENCH_IDS = Object.freeze(['T22', 'T25', 'T48', 'T53']);
export const SEED_ID = 'SEED';
export const wireTest = (/** @type {string} */ id) => `phase_${id}`;
/** Import a file of `./tests/`. @param {string} f */
const defaultImporter = (f) => import(new URL(`./tests/${f}`, import.meta.url).href);
/**
 * Import the phase's registry files (skipping missing ones) and `perf.js`,
 * then return the phase's registered tests.
 * @param {string} phase
 * @param {{ registry?: any, importer?: (f: string) => Promise<unknown> }} [deps]
 */
export async function loadPhaseTests(phase, { registry = defaultRegistry, importer = defaultImporter } = {}) {
  const missingModules = [];
  for (const f of ['perf.js', ...PHASE_MODULES[/** @type {'A'} */ (phase)]]) {
    try {
      await importer(f);
    } catch (e) {
      const err = /** @type {any} */ (e);
      if (err?.code === 'ERR_MODULE_NOT_FOUND' && String(err.message).includes(f))
        missingModules.push(f);
      else throw e;
    }
  }
  const tests = registry
    .list()
    .filter((/** @type {any} */ t) => [].concat(t.phase ?? []).includes(phase))
    .filter((/** @type {any} */ t) => !BENCH_IDS.includes(t.id));
  return { tests, missingModules };
}
/** `b` with `preset: presets` and wire id `<prefix>.<b.id>`. */
const onPresets = (/** @type {any} */ b, /** @type {string} */ prefix, /** @type {string[]} */ presets) => ({
  ...b,
  id: `${prefix}.${b.id}`,
  axes: { ...b.axes, preset: [...presets] },
});
/**
 * Extra Matrix_Blocks of the phase: matrix-backed phase tests and the Seed_Sweep.
 * @param {any[]} tests @param {string[]} presets
 */
export function phaseBlocks(tests, presets) {
  const ctx = { config: null, seeds: null };
  const own = tests
    .filter((t) => t.matrix)
    .flatMap((t) => resolveMatrix(t, ctx).matrix.map((b) => onPresets(b, wireTest(t.id), presets)));
  const seeds = seedBlocks({}).map((b) => onPresets(b, SEED_ID, presets));
  return [...own, ...seeds];
}
/** Failure-safe result of one test call. @param {() => any} f */
const safely = async (f) => {
  try {
    const r = (await f()) ?? {};
    return { pass: r.pass === true, metrics: r.metrics ?? r.metric ?? null, expected: r.expected ?? null, detail: String(r.detail ?? '') };
  } catch (e) {
    return { pass: false, metrics: null, expected: null, detail: e instanceof Error ? e.message : String(e) };
  }
};
/**
 * Evaluate the phase after the sweep. `variant(rows, k, name)` splits rows by preset.
 * @param {{ phase: string, tests: any[], missingModules: string[], presets: string[],
 *   rows: any[], md: string, registry?: any, variant: Function,
 *   benchDeps?: Parameters<typeof loadChargeModelBench>[0] }} p
 */
export async function evaluatePhase({ phase, tests, missingModules, presets, rows, md, registry = defaultRegistry, variant, benchDeps }) {
  const targets = [];
  for (const t of tests) {
    const res = {};
    for (const [k, preset] of presets.entries()) {
      const ctx = { config: preset, seeds: null };
      res[preset] = await safely(() => {
        if (!t.matrix) return t.run(ctx);
        const mine = variant(rowsOfTest(rows, wireTest(t.id)), k, preset);
        const bad = mine.filter((/** @type {any} */ r) => r.status === 'error');
        if (!mine.length) throw new Error(`no Matrix_Rows for ${t.id}`);
        if (bad.length) throw new Error(bad.map((/** @type {any} */ r) => `block ${r.block}: ${r.error ?? 'error'}`).join('; '));
        return t.check(mine, ctx);
      });
    }
    targets.push({ id: t.id, kind: t.kind, secondary: t.secondary === true, results: res });
  }
  const S = rowsOfTest(rows, SEED_ID);
  const seedSweep = Object.fromEntries(
    presets.map((p, k) => [p, seedResults(variant(S, k, p), [...DEFAULT_SEEDS])]),
  );
  const timings = [];
  for (const id of BENCH_IDS) {
    const t = registry.get(id);
    if (!t) timings.push({ id, status: 'not registered' });
    else if (typeof t.run !== 'function') timings.push({ id, status: 'not a run test' });
    else {
      const r = await safely(() => t.run({ config: presets[1], seeds: null }));
      timings.push({ id, status: 'measured', preset: presets[1], ...r, budget: budgetCheck(id, r, md) });
    }
  }
  const blockers = phaseBlockers(timings, registry, md);
  // Phase B: the T48 table (just rewritten by the T48 run above), so the
  // Charge_Model decision of task 5.27 sees sqe-dsf and eeqbc-dsf costs.
  const chargeModelBench = phase === 'B' ? loadChargeModelBench(benchDeps) : undefined;
  return { phase, missingModules, targets, seedSweep, timings, blockers, ...(chargeModelBench && { chargeModelBench }) };
}
