/** Phase result evaluation split from fidelityPhase.js. */
import { registry as defaultRegistry } from './registry.js';
import { rowsOfTest } from './matrixTests.js';
import { DEFAULT_SEEDS } from './tests/realismSeeds.js';
import { seedResults } from './tests/realismSeedCheck.js';
import { budgetCheck, phaseBlockers } from './fidelityGate.js';
import { loadChargeModelBench } from './fidelityBench.js';
import { BENCH_IDS, SEED_ID, wireTest } from './fidelityPhase.js';

/** Failure-safe result of one test call. @param {() => any} f */
const safely = async (f) => {
  try {
    const r = (await f()) ?? {};
    return {
      pass: r.pass === true,
      metrics: r.metrics ?? r.metric ?? null,
      expected: r.expected ?? null,
      detail: String(r.detail ?? ''),
    };
  } catch (e) {
    return {
      pass: false,
      metrics: null,
      expected: null,
      detail: e instanceof Error ? e.message : String(e),
    };
  }
};
/**
 * Evaluate the phase after the sweep. `variant(rows, k, name)` splits rows by preset.
 * @param {{ phase: string, tests: any[], missingModules: string[], presets: string[],
 *   rows: any[], md: string, registry?: any, variant: Function,
 *   benchDeps?: Parameters<typeof loadChargeModelBench>[0] }} p
 */
export async function evaluatePhase({
  phase,
  tests,
  missingModules,
  presets,
  rows,
  md,
  registry = defaultRegistry,
  variant,
  benchDeps,
}) {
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
        if (bad.length)
          throw new Error(
            bad.map((/** @type {any} */ r) => `block ${r.block}: ${r.error ?? 'error'}`).join('; '),
          );
        return t.check(mine, ctx);
      });
    }
    targets.push({
      id: t.id,
      kind: t.kind,
      secondary: t.secondary === true,
      results: res,
    });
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
      timings.push({
        id,
        status: 'measured',
        preset: presets[1],
        ...r,
        budget: budgetCheck(id, r, md),
      });
    }
  }
  const blockers = phaseBlockers(timings, registry, md);
  // Phase B: the T48 table (just rewritten by the T48 run above), so the
  // Charge_Model decision of task 5.27 sees sqe-dsf and eeqbc-dsf costs.
  const chargeModelBench = phase === 'B' ? loadChargeModelBench(benchDeps) : undefined;
  return {
    phase,
    missingModules,
    targets,
    seedSweep,
    timings,
    blockers,
    ...(chargeModelBench && { chargeModelBench }),
  };
}
