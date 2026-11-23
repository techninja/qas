/**
 * Matrix_Block helpers for Matrix_Sweep-backed Validation_Suite tests
 * (Req 7.6, 22.29).
 *
 * A matrix-backed test declares `matrix: [block(...), ...]` and a
 * `check(rows, ctx)` that reads its Matrix_Rows. The registry runs the blocks
 * of every selected test as one Matrix_Sweep; block ids only need to be
 * unique within one test, because the registry prefixes them with the test
 * id on the wire and strips the prefix again before calling `check`.
 * @module scripts/validate/matrixTests
 */

/** Separator between test id and block id in the wire block id. */
export const BLOCK_SEP = '.';

/**
 * @typedef {object} MatrixBlock
 * @property {string} id
 * @property {Record<string, (number | string)[]>} axes - Axis name → value list.
 * @property {string[]} [output] - Output items (Req 22.x), e.g. `['molecules']`.
 * @property {string[]} [detail] - Detail items, e.g. `['atoms', 'bond_list']`.
 * @property {[number, number]} [obs_window] - Observables frame window.
 */

/** @param {unknown} v */
const asList = (v) => (Array.isArray(v) ? [...v] : [v]);

/**
 * Build one Matrix_Block. A scalar axis value becomes a one-value list.
 * @param {string} id
 * @param {Record<string, unknown>} axes
 * @param {{ output?: string[], detail?: string[], obs_window?: [number, number] }} [opts]
 * @returns {Readonly<MatrixBlock>}
 */
export function block(id, axes, { output, detail, obs_window } = {}) {
  if (typeof id !== 'string' || !id) throw new Error('block id must be a non-empty string');
  if (id.includes(BLOCK_SEP)) throw new Error(`block id ${id} must not contain '${BLOCK_SEP}'`);
  if (!axes || typeof axes !== 'object' || Array.isArray(axes))
    throw new Error(`block ${id}: axes must be an object`);
  /** @type {MatrixBlock} */
  const b = { id, axes: Object.fromEntries(Object.entries(axes).map(([k, v]) => [k, asList(v)])) };
  if (output?.length) b.output = [...output];
  if (detail?.length) b.detail = [...detail];
  if (obs_window) b.obs_window = [obs_window[0], obs_window[1]];
  return Object.freeze(b);
}

/**
 * Rows of one block, in row order.
 * @template {{ block?: string }} R
 * @param {R[]} rows @param {string} blockId
 * @returns {R[]}
 */
export const rowsFor = (rows, blockId) => rows.filter((r) => r.block === blockId);

/** Wire block id of `blockId` in test `testId`. */
export const wireId = (/** @type {string} */ testId, /** @type {string} */ blockId) =>
  `${testId}${BLOCK_SEP}${blockId}`;

/**
 * Number of Matrix_Cells of `blocks` (sum over blocks of the axis-length product).
 * @param {MatrixBlock[]} blocks
 */
export const cellCount = (blocks) =>
  blocks.reduce((n, b) => n + Object.values(b.axes).reduce((m, v) => m * v.length, 1), 0);

/**
 * One Matrix_Spec for the blocks of `tests`, with wire ids `<testId>.<blockId>`.
 * A block with no `preset` axis gets `preset: [config]` when `config` is set.
 * @param {{ id: string, matrix: MatrixBlock[] }[]} tests
 * @param {{ name?: string, config?: string | null }} [opts]
 */
export function buildSpec(tests, { name = 'validate', config = null } = {}) {
  const blocks = tests.flatMap((t) =>
    t.matrix.map((b) => {
      const axes =
        config && !('preset' in b.axes) ? { ...b.axes, preset: [config] } : { ...b.axes };
      return { ...b, id: wireId(t.id, b.id), axes };
    }),
  );
  return { name, blocks };
}

/**
 * Rows of test `testId` with the `<testId>.` prefix stripped from `block`.
 * @param {Record<string, any>[]} rows @param {string} testId
 */
export function rowsOfTest(rows, testId) {
  const prefix = `${testId}${BLOCK_SEP}`;
  return rows
    .filter(
      (r) =>
        typeof r.block === 'string' &&
        r.block.startsWith(prefix) &&
        !r.block.slice(prefix.length).includes(BLOCK_SEP),
    )
    .map((r) => ({ ...r, block: r.block.slice(prefix.length) }));
}
