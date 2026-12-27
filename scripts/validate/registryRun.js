/**
 * Validation_Suite test runner: matrix resolution, the shared Matrix_Sweep,
 * and parallel / exclusive test execution (split from registry.js).
 * @module scripts/validate/registryRun
 */
import { runMatrix as defaultRunMatrix } from '../sweep/run.js';
import { matrixRun, resolveMatrix, runSweepOnce } from './registrySweep.js';
import { phaseFields } from './registryPhase.js';

/** @typedef {import('./registry.js').TestDef} TestDef */
/** @typedef {import('./registry.js').RunContext} RunContext */
/** @typedef {import('./registry.js').Result} Result */
/** @typedef {import('./registry.js').Kind} Kind */
/** @typedef {import('./registry.js').Seeds} Seeds */
/** @typedef {import('./registry.js').Options} Options */
/** @typedef {import('./registry.js').MatrixRunner} MatrixRunner */

export { normaliseBlocks, resolveMatrix } from './registrySweep.js';

/** @param {unknown} v @returns {Record<string, unknown>} */
const asObject = (v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? /** @type {any} */ (v)
    : v === null || v === undefined
      ? {}
      : { summary: v };
/**
 * Run tests in parallel; a thrown error becomes a failed result. The blocks
 * of all matrix-backed tests run first as one Matrix_Sweep (Req 22.29).
 * A run test with `exclusive: true` runs alone, one at a time, after every
 * other test and the sweep have settled. Results keep the order of `tests`.
 * @param {TestDef[]} tests @param {RunContext} ctx
 * @param {{ runMatrix?: MatrixRunner }} [deps]
 * @returns {Promise<Result[]>}
 */
export async function runTests(allTests, ctx, { runMatrix = defaultRunMatrix } = {}) {
  /** @type {TestDef[]} */
  const tests = allTests.map((t) => {
    try {
      return resolveMatrix(t, ctx);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return {
        id: t.id,
        kind: t.kind,
        ...phaseFields(t),
        run: () => Promise.reject(new Error(msg)),
      };
    }
  });
  const matrixTests = tests.filter((t) => t.matrix);
  const sweep = matrixTests.length ? runSweepOnce(matrixTests, ctx, runMatrix) : null;
  /** @param {TestDef} t @returns {Promise<Result>} */
  const runOne = async (t) => {
    const { id, kind } = t;
    const ph = phaseFields(t);
    try {
      const run = t.matrix
        ? matrixRun(t, /** @type {Promise<any>} */ (sweep))
        : /** @type {any} */ (t.run);
      const r = (await run(ctx)) ?? /** @type {any} */ ({});
      const metrics = asObject(r.metrics ?? /** @type {any} */ (r).metric);
      return {
        id,
        kind,
        pass: r.pass === true,
        metrics,
        expected: asObject(r.expected),
        detail: String(r.detail ?? ''),
        ...ph,
      };
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      return {
        id,
        kind,
        pass: false,
        metrics: {},
        expected: {},
        detail,
        ...ph,
      };
    }
  };
  // `exclusive` run tests (timing-sensitive, e.g. T22 `--bench`) run one at a
  // time after every other test and the Matrix_Sweep have settled.
  const isExclusive = (/** @type {TestDef} */ t) => !t.matrix && t.exclusive === true;
  /** @type {Result[]} */
  const done = new Array(tests.length);
  await Promise.all(
    tests.map(async (t, i) => (isExclusive(t) ? null : (done[i] = await runOne(t)))),
  );
  if (sweep) await sweep;
  for (const [i, t] of tests.entries()) if (isExclusive(t)) done[i] = await runOne(t);
  return done;
}
