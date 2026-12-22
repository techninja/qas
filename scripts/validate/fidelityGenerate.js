/** Fidelity_Report generation implementation split from fidelity.js. */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { cellCount, rowsOfTest } from './matrixTests.js';
import { checkRows, directResults } from './fold.js';
import { run as defaultRun } from './harness.js';
import { casesFor } from './tests/baseline.js';
import { activeExperiments } from './tests/experiments.js';
import { loadReference } from './reference.js';
import { fidelityVerdict } from './metrics.js';
import { testRecords } from './fidelityTests.js';
import { evaluatedPairs } from './fidelityTable.js';
import { itemMetrics } from './fidelityItemMetrics.js';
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
import { renderMarkdown } from './fidelityReport.js';
import { readUpgradeTodo } from './thresholds.js';
import { ROOT } from '../toolchain/probe.js';
import { runMatrix as defaultRunMatrix } from '../sweep/run.js';

export const OUT_DIR = join(ROOT, 'docs', 'fidelity');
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
  const extra = await itemMetrics(canonical, presets, doc, run);
  for (const d of extra)
    if (!entries.some((e) => e.id === d.ref))
      throw new Error(`missing reference entry ${d.ref} for item ${canonical}`);
  const phaseDeps = deps.registry
    ? {
        registry: deps.registry,
        importer: deps.phaseImporter ?? (async () => {}),
      }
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
  const { tests, details, approvedUpdates } = testRecords(rb, rc, {
    doc,
    md,
    ids,
  });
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
