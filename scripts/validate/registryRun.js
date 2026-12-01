/**
 * Validation_Suite test runner: matrix resolution, the shared Matrix_Sweep,
 * and parallel / exclusive test execution (split from registry.js).
 * @module scripts/validate/registryRun
 */
import { runMatrix as defaultRunMatrix } from '../sweep/run.js';
import { block, buildSpec, cellCount, rowsOfTest } from './matrixTests.js';
import { phaseFields } from './registryPhase.js';

/** @typedef {import('./registry.js').TestDef} TestDef */
/** @typedef {import('./registry.js').RunContext} RunContext */
/** @typedef {import('./registry.js').Result} Result */
/** @typedef {import('./registry.js').Kind} Kind */
/** @typedef {import('./registry.js').Seeds} Seeds */
/** @typedef {import('./registry.js').Options} Options */
/** @typedef {import('./registry.js').MatrixRunner} MatrixRunner */

/**
 * Frozen Matrix_Blocks of test `id`; throws on an empty list or a duplicate block id.
 * @param {string} id @param {unknown} matrix
 */
export function normaliseBlocks(id, matrix) {
  if (!Array.isArray(matrix) || !matrix.length)
    throw new Error(`test ${id}: matrix must be a non-empty block list`);
  const blocks = matrix.map((b) => block(b?.id, b?.axes, b ?? {}));
  const seen = new Set();
  for (const b of blocks) {
    if (seen.has(b.id)) throw new Error(`test ${id}: duplicate block id ${b.id}`);
    seen.add(b.id);
  }
  return Object.freeze(blocks);
}

/**
 * `t` with its matrix as a block list: a function matrix is called with `ctx`.
 * @param {TestDef} t @param {RunContext} ctx @returns {TestDef}
 */
export function resolveMatrix(t, ctx) {
  if (typeof t.matrix !== 'function') return t;
  return { ...t, matrix: normaliseBlocks(t.id, /** @type {any} */ (t.matrix)(ctx)) };
}

/** @param {unknown} v @returns {Record<string, unknown>} */
const asObject = (v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? /** @type {any} */ (v)
    : v === null || v === undefined
      ? {}
      : { summary: v };

/**
 * Run the blocks of all matrix-backed `tests` as one Matrix_Sweep. Resolves
 * to the sweep result, or to `{failure}` if the runner threw.
 * @param {TestDef[]} tests @param {RunContext} ctx @param {MatrixRunner} runMatrix
 */
async function runSweepOnce(tests, ctx, runMatrix) {
  const spec = buildSpec(/** @type {any} */ (tests), { config: ctx.config });
  // The pid keeps concurrent runs (one per preset) off one matrix file.
  const name = `${spec.name}-p${process.pid}`;
  try {
    return await runMatrix(spec, { name, maxCells: cellCount(spec.blocks) });
  } catch (e) {
    return { failure: `Matrix_Sweep failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/**
 * The run function of a matrix-backed test: its rows from the shared sweep,
 * failing on an `error` row, a failed sweep, or a sweep that wrote no rows.
 * @param {TestDef} t @param {Promise<any>} sweep
 */
const matrixRun = (t, sweep) => async (/** @type {RunContext} */ ctx) => {
  const s = await sweep;
  if (s.failure) throw new Error(s.failure);
  const rows = rowsOfTest(s.rows ?? [], t.id);
  const errors = rows.filter((r) => r.status === 'error');
  if (errors.length)
    throw new Error(errors.map((r) => `block ${r.block}: ${r.error ?? 'error'}`).join('; '));
  if (!rows.length) {
    const last = String(s.stderr ?? '')
      .trim()
      .split('\n')
      .pop();
    throw new Error(
      `Matrix_Sweep wrote no rows for ${t.id} (exit ${s.code})${last ? `: ${last}` : ''}`,
    );
  }
  return /** @type {any} */ (t.check)(rows, ctx);
};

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
      return { id, kind, pass: false, metrics: {}, expected: {}, detail, ...ph };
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
