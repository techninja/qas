/**
 * Folding check for gap-fix presets (Req 6.2, 22.30): run the Baseline_Tests
 * for several presets as one Matrix_Sweep, apply each test's `check` to its
 * rows, and decide which presets may be folded into `baseline`.
 *
 * Each Baseline_Test argv (`[scene, frames, ...flags]`) becomes one
 * Matrix_Block. A multi-run test gets one block per argv, `r0`, `r1`, …
 * in `args` order. A `direct` case (T3, `--pair-profile`: no simulation, so
 * no Matrix_Block) runs once per preset through the CLI (`directResults`)
 * and its result is merged into `checkRows` in case order. Every block carries `preset: [reference, ...presets]`, so
 * the reference preset runs in the same sweep as the candidates.
 *
 * `--spark` (the single-run legacy spark) runs the scene's default spark
 * frame D before the `frames` output frames and then fires. A Matrix_Cell
 * only has spark-at semantics, so `--spark` maps to `spark: D` with
 * `frames: frames + D`: the same D steps, ignition, then `frames` steps. The
 * final state is the same; the TSV has D extra leading rows.
 *
 * Matrix-backed Gate_Tests (T6 on `argon_water`, `experiments.js` `GATES`)
 * join the same sweep with their own block and `preset` axis; their `check`
 * runs on the rows of each preset.
 *
 * Blocks: `foldBlocks.js`; per-preset results: `foldRows.js`; verdicts and
 * table: `foldVerdict.js` (all re-exported here).
 *
 * CLI: `node scripts/validate/fold.js --presets a,b,c [--reference baseline]
 *      [--compare-single] [--json]`
 * @module scripts/validate/fold
 */
import { pathToFileURL } from 'node:url';
import { CASES, runBaseline } from './tests/baseline.js';
import { GATES } from './tests/experiments.js';
import { runMatrix as defaultRunMatrix } from '../sweep/run.js';
import { run as defaultRun } from './harness.js';
import { argvsOf, foldSpec, isDirect, sparkFrames } from './foldBlocks.js';
import { checkRows, directResults } from './foldRows.js';
import { formatTable, verdict } from './foldVerdict.js';
export { argvToBlock, isDirect, sparkFrames, foldSpec } from './foldBlocks.js';
export { directResults, checkRows } from './foldRows.js';
export { KNOWN_FAILURES, verdict, formatTable } from './foldVerdict.js';
/**
 * Run the fold check as one Matrix_Sweep.
 * @param {{ presets: string[], reference?: string, cases?: typeof CASES,
 *           runMatrix?: typeof defaultRunMatrix, run?: typeof defaultRun }} opts
 */
export async function foldCheck({
  presets,
  reference = 'baseline',
  cases = CASES,
  matrixCases = GATES,
  runMatrix = defaultRunMatrix,
  run = defaultRun,
}) {
  const all = [reference, ...presets.filter((p) => p !== reference)];
  const scenes = cases
    .filter((c) => !isDirect(c))
    .flatMap((c) =>
      argvsOf(c)
        .filter((a) => a.includes('--spark'))
        .map((a) => a[0]),
    );
  const spec = foldSpec(cases, all, await sparkFrames(scenes, run), matrixCases);
  const sweep = await runMatrix(spec, { noTiming: true });
  if (!sweep.written)
    throw new Error(`fold sweep wrote no rows (exit ${sweep.code}): ${sweep.stderr.slice(-2000)}`);
  const results = checkRows(
    cases,
    all,
    sweep.rows,
    matrixCases,
    await directResults(cases, all, run),
  );
  const verdicts = Object.fromEntries(
    all.filter((p) => p !== reference).map((p) => [p, verdict(results[reference], results[p])]),
  );
  return {
    reference,
    presets: all,
    results,
    verdicts,
    cells: sweep.cells,
    jsonlPath: sweep.jsonlPath,
  };
}
/**
 * Single-run results for the same presets and cases, keyed like `checkRows`.
 * @param {string[]} presets @param {typeof CASES} [cases] @param {typeof defaultRun} [run]
 */
export async function singleResults(presets, cases = CASES, run = defaultRun) {
  const res = {};
  for (const p of presets) {
    res[p] = {};
    await Promise.all(
      cases.map(async (c) => {
        res[p][c.id] = await runBaseline(c, { config: p }, run);
      }),
    );
  }
  return res;
}
async function main(argv) {
  const get = (f) => {
    const i = argv.indexOf(f);
    return i < 0 ? null : argv[i + 1];
  };
  const presets = (get('--presets') ?? '').split(',').filter(Boolean);
  if (!presets.length)
    throw new Error(
      'usage: fold.js --presets a,b,c [--reference baseline] [--compare-single] [--json]',
    );
  const r = await foldCheck({ presets, reference: get('--reference') ?? 'baseline' });
  const single = argv.includes('--compare-single') ? await singleResults(r.presets) : null;
  if (argv.includes('--json')) {
    const strip = (o) =>
      Object.fromEntries(
        Object.entries(o).map(([p, t]) => [
          p,
          Object.fromEntries(
            Object.entries(t).map(([id, x]) => [id, { pass: x.pass, metric: x.metric }]),
          ),
        ]),
      );
    console.log(
      JSON.stringify(
        {
          reference: r.reference,
          results: strip(r.results),
          verdicts: r.verdicts,
          single: single && strip(single),
        },
        null,
        2,
      ),
    );
  } else {
    console.log(formatTable(r, single));
    console.log(`\n${r.cells} cells; rows in ${r.jsonlPath}`);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
