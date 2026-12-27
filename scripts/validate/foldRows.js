/**
 * Fold check results per preset: Matrix_Rows through each case's `check`,
 * and the `direct` cases through the CLI (split from fold.js).
 * @module scripts/validate/foldRows
 */
import { rowsOfTest } from './matrixTests.js';
import { withConfig } from './tests/baseline.js';
import { toTest } from './tests/experiments.js';
import { run as defaultRun, SimError, failedResult } from './harness.js';
import { argvsOf, isDirect } from './foldBlocks.js';

/** @typedef {typeof import('./tests/baseline.js').CASES} Cases */
/** @typedef {typeof import('./tests/experiments.js').GATES} Gates */

/** `{k: v}` as `k=v` words. @param {Record<string, unknown>} o */
const words = (o) =>
  Object.entries(o ?? {})
    .map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toFixed(3) : v}`)
    .join(' ');
/**
 * Result of a matrix-backed case for one preset's rows (error rows fail).
 * @param {Gates[number]} e @param {Record<string, any>[]} mine
 */
function matrixResult(e, mine) {
  const fail = (/** @type {string} */ metric) => ({
    pass: false,
    metric,
    expected: '',
    stdout: [],
    stderr: [],
  });
  if (!mine.length) return fail('missing row');
  const bad = mine.find((r) => r.status !== 'ok');
  if (bad) return fail(`error: ${bad.error ?? 'error'}`);
  const r = toTest(e).check(mine);
  return {
    pass: r.pass,
    metric: words(r.metrics) + (r.detail ? ` (${r.detail})` : ''),
    expected: words(r.expected),
    stdout: [],
    stderr: [],
  };
}
/**
 * Results of the `direct` cases, per preset: one CLI run each with
 * `--config <preset>`, `check(stdout, stderr)`, outputs kept like `checkRows`.
 * @param {Cases} cases @param {string[]} presets @param {typeof defaultRun} [run]
 * @returns {Promise<Record<string, Record<string, any>>>}
 */
export async function directResults(cases, presets, run = defaultRun) {
  /** @type {Record<string, Record<string, any>>} */
  const res = {};
  const direct = cases.filter(isDirect);
  for (const p of presets) {
    res[p] = {};
    await Promise.all(
      direct.map(async (c) => {
        const argv = withConfig(/** @type {string[]} */ (c.args), p);
        try {
          const { stdout, stderr } = await run(argv);
          res[p][c.id] = { ...c.check(stdout, stderr), stdout: [stdout], stderr: [stderr] };
        } catch (e) {
          if (!(e instanceof SimError)) throw e;
          res[p][c.id] = { ...failedResult(e, c.expected), stdout: [], stderr: [e.stderr] };
        }
      }),
    );
  }
  return res;
}
/**
 * Apply each case's `check` to its rows, per preset. A `direct` case takes
 * its result from `direct[preset][id]` (`directResults`); missing → failed.
 * @param {Cases} cases @param {string[]} presets @param {Record<string, any>[]} rows
 * @returns {Record<string, Record<string, {pass: boolean, metric: string, expected: string, stdout: string[], stderr: string[]}>>}
 *   preset → test id → result (with the captured outputs, one per run).
 */
export function checkRows(cases, presets, rows, matrixCases = [], direct = {}) {
  /** @type {Record<string, any>} */
  const res = {};
  for (const p of presets) {
    res[p] = {};
    for (const c of cases) {
      if (isDirect(c)) {
        res[p][c.id] = direct[p]?.[c.id] ?? {
          pass: false,
          metric: 'not run',
          expected: c.expected,
          stdout: [],
          stderr: [],
        };
        continue;
      }
      const argvs = argvsOf(c);
      const mine = rowsOfTest(rows, c.id).filter((r) => r.preset === p);
      const runs = argvs.map((_, i) => mine.find((r) => r.block === `r${i}`));
      // findIndex: `find` would return the missing (undefined) run itself.
      const k = runs.findIndex((r) => !r || r.status !== 'ok' || !r.output);
      if (k >= 0) {
        const bad = runs[k];
        const why = bad ? `error: ${bad.error ?? 'no output'}` : 'missing row';
        res[p][c.id] = { pass: false, metric: why, expected: c.expected, stdout: [], stderr: [] };
        continue;
      }
      const so = runs.map((r) => r.output.stdout),
        se = runs.map((r) => r.output.stderr);
      const r =
        argvs.length > 1 || Array.isArray(c.args[0]) ? c.check(so, se) : c.check(so[0], se[0]);
      res[p][c.id] = { ...r, stdout: so, stderr: se };
    }
    for (const e of matrixCases)
      res[p][e.id] = matrixResult(
        e,
        rowsOfTest(rows, e.id).filter((r) => r.preset === p),
      );
  }
  return res;
}
