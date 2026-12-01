/**
 * Fidelity_Report generator (design §9, Req 19.3, 19.7, 19.8, 19.10, 20.4, 22.30).
 *
 * `npm run fidelity -- --item <key> --baseline <cfg> --candidate <cfg>`
 *
 * 1. Load the Reference_Dataset entries whose `affects` includes the item
 *    (`reference.entriesFor`). Every reference id the item's Realism_Metrics
 *    need (`fidelityMetrics.requiredRefs`) must be present, else the report
 *    stops naming the id and writes nothing.
 * 2. Build one Matrix_Spec whose blocks all carry `preset: [baseline,
 *    candidate]`: the metric scenes (`M.<key>`) and one block per
 *    Baseline_Test run plus the matrix-backed gates (`fold.foldSpec`, with
 *    T14 added for `noble-wall`). Run it once with `runMatrix` and split the
 *    rows by the `preset` coordinate (`coords[2]`). `direct` Baseline_Tests
 *    (T3 `--pair-profile`, no simulation) run per preset via `deps.run`.
 * 3. Errors, Fidelity_Score, Realism_Gain, and the verdict come from
 *    `metrics.fidelityVerdict`; approval gating and the Req 19.7 details come
 *    from `fidelityTests.js`.
 * 4. Write `docs/fidelity/<item>-<yyyymmdd>.md` and the `.json` sidecar.
 *
 * With `--phase P` (`fidelityPhase.js`) the same Matrix_Sweep also carries
 * phase P's Target_Test blocks and a `grid_fill` Seed_Sweep; T22, T25, T48,
 * T53 then run as single-process `--bench` runs, and an exceeded budget
 * without an approved Threshold_Update turns an accept into keep-baseline.
 *
 * The verdict is not applied to `config.rs` (task 19.2). Argument parsing,
 * the Matrix_Spec and metric measurement are in `fidelityPlan.js`, the
 * sidecar document in `fidelitySidecar.js`.
 * @module scripts/validate/fidelity
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cellCount, rowsOfTest } from './matrixTests.js';
import { checkRows, directResults } from './fold.js';
import { run as defaultRun } from './harness.js';
import { casesFor } from './tests/baseline.js';
import { activeExperiments } from './tests/experiments.js';
import { loadReference } from './reference.js';
import { fidelityVerdict } from './metrics.js';
import { testRecords } from './fidelityTests.js';
import { evaluatedPairs, tableMetrics } from './fidelityTable.js';
import { lepsMetrics } from './fidelityLeps.js';
import { soMetrics } from './fidelitySo.js';
import { hbMetrics } from './fidelityHb.js';
import {
  fidelitySpec,
  measure,
  parseArgs,
  referencesFor,
  requiredTests,
  variant,
  ymd,
} from './fidelityPlan.js';
import { buildSidecar } from './fidelitySidecar.js';
import { evaluatePhase, loadPhaseTests, phaseBlocks } from './fidelityPhase.js';
export {
  requiredTests,
  ymd,
  parseArgs,
  referencesFor,
  fidelitySpec,
  measure,
} from './fidelityPlan.js';
import { renderMarkdown } from './fidelityReport.js';
import { readUpgradeTodo } from './thresholds.js';
import { ROOT } from '../toolchain/probe.js';
import { runMatrix as defaultRunMatrix } from '../sweep/run.js';

export const OUT_DIR = join(ROOT, 'docs', 'fidelity');
/**
 * Generate one report.
 * @param {string[]} argv
 * @param {{ runMatrix?: typeof defaultRunMatrix, run?: typeof defaultRun, write?: (path: string, text: string) => Promise<void> | void,
 *   now?: () => Date, loadReference?: () => any, readUpgradeTodo?: () => string, outDir?: string, log?: (s: string) => void,
 *   registry?: any, phaseImporter?: (f: string) => Promise<unknown> }} [deps]
 *   `registry` replaces the process-wide test registry for `--phase`; when it
 *   is given and `phaseImporter` is not, no phase files are imported.
 */
export async function main(argv, deps = {}) {
  const {
    runMatrix = defaultRunMatrix,
    run = defaultRun,
    now = () => new Date(),
    outDir = OUT_DIR,
    log = console.log,
    write = async (p, t) => {
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, t);
    },
  } = deps;
  const args = parseArgs(argv);
  const doc = (deps.loadReference ?? loadReference)();
  const { canonical, entries } = referencesFor(doc, args.item);
  const md = (deps.readUpgradeTodo ?? readUpgradeTodo)();
  const CASES = casesFor(md);
  const presets = [args.baseline, args.candidate],
    required = requiredTests(canonical, args.candidate);
  const extra =
    canonical === 'bond_table'
      ? tableMetrics(presets, doc)
      : canonical === 'leps'
        ? await lepsMetrics(presets, run)
        : canonical === 'so'
          ? await soMetrics(presets, run)
          : canonical === 'hb'
            ? await hbMetrics(presets, run)
            : [];
  for (const d of extra)
    if (!entries.some((e) => e.id === d.ref))
      throw new Error(`missing reference entry ${d.ref} for item ${canonical}`);
  const phaseDeps = deps.registry
    ? { registry: deps.registry, importer: deps.phaseImporter ?? (async () => {}) }
    : deps.phaseImporter
      ? { importer: deps.phaseImporter }
      : {};
  const loaded = args.phase ? await loadPhaseTests(args.phase, phaseDeps) : null;
  const { spec, gates } = fidelitySpec(
    canonical,
    presets,
    required,
    loaded ? phaseBlocks(loaded.tests, presets) : [],
    CASES,
    activeExperiments(md),
  );
  const date = now();
  const sweep = await runMatrix(spec, {
    name: spec.name,
    maxCells: cellCount(spec.blocks),
    noTiming: true,
    date,
  });
  if (!sweep.written)
    throw new Error(
      `fidelity sweep wrote no rows (exit ${sweep.code}): ${String(sweep.stderr ?? '').slice(-2000)}`,
    );
  const M = rowsOfTest(sweep.rows, 'M');
  const metrics = measure(
    canonical,
    entries,
    variant(M, 0, args.baseline),
    variant(M, 1, args.candidate),
    presets,
    extra,
  );
  const results = checkRows(
    CASES,
    presets,
    sweep.rows,
    gates,
    await directResults(CASES, presets, run),
  );
  const [rb, rc] = presets.map((p) => results[p]);
  const ids = Object.keys(rc);
  const { tests, details, approvedUpdates } = testRecords(rb, rc, { doc, md, ids });
  let v = fidelityVerdict({
    base: metrics.map((m) => m.base),
    cand: metrics.map((m) => m.cand),
    tests,
    required,
    approvedUpdates,
  });
  const phase = loaded
    ? await evaluatePhase({
        phase: args.phase,
        ...loaded,
        presets,
        rows: sweep.rows,
        md,
        registry: phaseDeps.registry,
        variant,
      })
    : null;
  if (phase?.blockers.length) v = { ...v, verdict: 'keep-baseline' };
  const pairs = canonical === 'bond_table' ? evaluatedPairs(extra) : [];
  const suffix = args.tag ? `-${args.tag}` : pairs.length ? `-${args.candidate}` : '';
  const base = join(outDir, `${args.item}${suffix}-${ymd(date)}`);
  const sidecar = buildSidecar(
    { args, canonical, date, doc, entries, metrics, extra, pairs, v },
    { tests, details, approvedUpdates, required, rb, rc, ids, sweep },
  );
  if (phase) sidecar.phase = phase;
  await write(`${base}.json`, `${JSON.stringify(sidecar, null, 2)}\n`);
  await write(`${base}.md`, renderMarkdown(sidecar));
  log(
    `${v.verdict}: Realism_Gain=${v.realismGain} score ${v.score.base.toFixed(4)} → ${v.score.cand.toFixed(4)}; failing ${v.failing.join(',') || 'none'}`,
  );
  for (const line of phase?.blockers ?? []) log(line);
  log(`wrote ${relative(ROOT, base)}.md and .json (rows: ${sidecar.sweep.jsonlPath})`);
  return sidecar;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
