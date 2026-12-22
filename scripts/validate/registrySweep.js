/** Shared Matrix_Sweep setup split from registryRun.js. */
import { block, buildSpec, cellCount, rowsOfTest } from './matrixTests.js';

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
  return {
    ...t,
    matrix: normaliseBlocks(t.id, /** @type {any} */ (t.matrix)(ctx)),
  };
}

/**
 * Run the blocks of all matrix-backed `tests` as one Matrix_Sweep. Resolves
 * to the sweep result, or to `{failure}` if the runner threw.
 * @param {TestDef[]} tests @param {RunContext} ctx @param {MatrixRunner} runMatrix
 */
export async function runSweepOnce(tests, ctx, runMatrix) {
  const spec = buildSpec(/** @type {any} */ (tests), { config: ctx.config });
  // The pid keeps concurrent runs (one per preset) off one matrix file.
  const name = `${spec.name}-p${process.pid}`;
  try {
    return await runMatrix(spec, { name, maxCells: cellCount(spec.blocks) });
  } catch (e) {
    return {
      failure: `Matrix_Sweep failed: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

/**
 * The run function of a matrix-backed test: its rows from the shared sweep,
 * failing on an `error` row, a failed sweep, or a sweep that wrote no rows.
 * @param {TestDef} t @param {Promise<any>} sweep
 */
export const matrixRun = (t, sweep) => async (/** @type {RunContext} */ ctx) => {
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
