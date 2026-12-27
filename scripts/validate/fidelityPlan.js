/**
 * Fidelity_Report plan: arguments, reference entries, the Matrix_Spec, and
 * metric values / errors of both variants (split from fidelity.js).
 * @module scripts/validate/fidelityPlan
 */
import { buildSpec } from './matrixTests.js';
import { foldSpec } from './fold.js';
import { CASES } from './tests/baseline.js';
import { EXPERIMENTS } from './tests/experiments.js';
import { SPARK_FRAMES } from './tests/realism.js';
import { entriesFor, resolveItem } from './reference.js';
import { relError, REQUIRED_TESTS } from './metrics.js';
import { ITEM_METRICS, METRICS, metricBlocks, requiredRefs } from './fidelityMetrics.js';

const USAGE =
  'usage: npm run fidelity -- --item <key> --baseline <cfg> --candidate <cfg> [--tag <name>] [--phase A|B|C|D]';
/** Phases of `--phase` (Req 2.2). */
export const PHASES = Object.freeze(['A', 'B', 'C', 'D']);
/** Tests the candidate must pass besides the Baseline_Tests. @param {string} item @param {string} candidate */
export const requiredTests = (item, candidate) => [
  ...(REQUIRED_TESTS[candidate] ?? (item === 'd3a' ? REQUIRED_TESTS['noble-wall'] : [])),
];
/** `yyyymmdd` (UTC). @param {Date} d */
export const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
/** @param {string[]} argv */
export function parseArgs(argv) {
  const get = (/** @type {string} */ k) => {
    const i = argv.indexOf(k);
    return i < 0 ? null : (argv[i + 1] ?? null);
  };
  const a = {
    item: get('--item'),
    baseline: get('--baseline') ?? 'baseline',
    candidate: get('--candidate'),
    // Optional report-name suffix, so two candidates on one item and day do
    // not overwrite each other (`<item>-<tag>-<yyyymmdd>.md`).
    tag: get('--tag'),
  };
  if (!a.item || !a.candidate) throw new Error(USAGE);
  // `--phase P`: phase P's Target_Tests, a grid_fill Seed_Sweep, and the
  // T22/T25/T48/T53 timings (`fidelityPhase.js`). Absent → no `phase` key.
  if (argv.includes('--phase')) {
    const p = String(get('--phase') ?? '').toUpperCase();
    if (!PHASES.includes(p))
      throw new Error(`--phase must be one of ${PHASES.join(', ')}\n${USAGE}`);
    return { ...a, phase: p };
  }
  if (a.baseline === a.candidate)
    throw new Error(`--baseline and --candidate must differ (both ${a.baseline})`);
  return a;
}
/**
 * Reference entries of the item and the ones its metrics need; throws naming
 * the first missing required id.
 * @param {any} doc @param {string} item
 */
export function referencesFor(doc, item) {
  const canonical = resolveItem(doc, item);
  const entries = entriesFor(doc, item);
  if (!ITEM_METRICS[canonical])
    throw new Error(`no Realism_Metrics defined for item "${canonical}"`);
  for (const id of requiredRefs(canonical))
    if (!entries.some((e) => e.id === id))
      throw new Error(`missing reference entry ${id} for item ${canonical}`);
  return { canonical, entries };
}
/**
 * The single Matrix_Spec of one report; `extra` are wire-ready blocks
 * (the `--phase` Target_Test and Seed_Sweep blocks, `fidelityPhase.phaseBlocks`);
 * `cases` and `experiments` are the definitions in force for the approvals read.
 */
export function fidelitySpec(
  canonical,
  presets,
  required,
  extra = [],
  cases = CASES,
  experiments = EXPERIMENTS,
) {
  const metrics = buildSpec([{ id: 'M', matrix: metricBlocks(canonical, presets) }]).blocks;
  const gates = experiments.filter((e) => e.kind === 'gate' || required.includes(e.id));
  const tests = foldSpec(cases, presets, SPARK_FRAMES, gates).blocks;
  return {
    spec: { name: `fidelity-${canonical}`, blocks: [...metrics, ...tests, ...extra] },
    gates,
  };
}
/** Rows of variant `k` (0 baseline, 1 candidate) by the preset coordinate. */
export const variant = (rows, k, name) =>
  rows.filter((r) => (Array.isArray(r.coords) ? r.coords[2] === k : r.preset === name));
/**
 * Metric values and errors of both variants. `extra` are metric definitions
 * beyond `ITEM_METRICS` (the `bond_table` pair metrics, `fidelityTable.js`);
 * `compute` gets the variant's rows and preset name.
 */
export function measure(canonical, entries, rowsB, rowsC, presets = [], extra = []) {
  return [...ITEM_METRICS[canonical].map((id) => METRICS[id]), ...extra].map((d) => {
    const id = d.id,
      e = d.ref ? entries.find((x) => x.id === d.ref) : null;
    const t = d.target ?? { value: e.value, unit: e.unit, note: '' };
    const vb = d.compute(rowsB, presets[0]),
      vc = d.compute(rowsC, presets[1]);
    const err = (/** @type {number | null} */ v) =>
      typeof v === 'number' && Number.isFinite(v) ? relError(v, t.value) : 1;
    const missing = [vb, vc]
      .map((v, k) =>
        typeof v === 'number' && Number.isFinite(v) ? null : k ? 'candidate' : 'baseline',
      )
      .filter(Boolean);
    return {
      id,
      ref: d.ref,
      refValue: t.value,
      unit: t.unit,
      uncertainty: e?.uncertainty ?? 0,
      note: t.note,
      baseValue: vb,
      candValue: vc,
      base: err(vb),
      cand: err(vc),
      missing,
    };
  });
}
