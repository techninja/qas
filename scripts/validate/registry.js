/**
 * Test registry, CLI options, and exit-code rule of the Validation_Suite
 * (Req 7.1–7.5).
 *
 * A test is `{id, kind: 'gate' | 'target', run(ctx)}`. `run` resolves to
 * `{pass, metrics?, expected?, detail?}`; a thrown error is a failed result.
 * Only a failed Gate_Test makes the exit code 1 (Req 7.4, 7.5).
 * `exclusive: true` on a run test makes it run alone after all other tests
 * (for timing measurements such as T22).
 *
 * A Matrix_Sweep-backed test is `{id, kind, matrix: MatrixBlock[], check(rows, ctx)}`
 * (Req 7.6, 22.29). The blocks of every selected matrix-backed test run as one
 * Matrix_Sweep through `runMatrix` (`deps.runMatrix` in tests); each test's
 * `check` gets the Matrix_Rows of its own blocks. An `error` row fails the test.
 * `matrix` may be a function `(ctx) => MatrixBlock[]`, resolved per run.
 *
 * `optIn: true` tests (the seed sweep) are not part of a default run: they are
 * selected when named, or when `--seeds` is given. `--seeds` with no named
 * ids selects only the opt-in tests.
 * `phase` ('A'..'D' or a list) and `secondary: true` (target only) feed the
 * checkpoint summary (`registryPhase.js`); a secondary test is never a blocker.
 *
 * Everything here is pure or injectable: `createRegistry`, `parseArgs`,
 * `selectTests`, `runTests`, `exitCode`, `buildJson`, and `main(argv, deps)`.
 * Argument parsing is in `registryArgs.js`, running in `registryRun.js`,
 * output in `registryReport.js`; all are re-exported here.
 * @module scripts/validate/registry
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { normaliseBlocks, runTests } from './registryRun.js';
import { parseArgs, selectTests } from './registryArgs.js';
import { buildJson, exitCode, formatTable } from './registryReport.js';
import { checkPhaseFields } from './registryPhase.js';
export { PHASE_LETTERS, checkpoints } from './registryPhase.js';
export { resolveMatrix, runTests } from './registryRun.js';
export { parseSeeds, parseArgs, selectTests } from './registryArgs.js';
export { DEFAULT_CONFIG, exitCode, buildJson, formatTable } from './registryReport.js';

/** @typedef {'gate' | 'target'} Kind */
/** @typedef {{ config: string | null, seeds: Seeds | null, proposed?: boolean }} RunContext */
/** @typedef {{ pass: boolean, metrics?: Record<string, unknown>,
 *              expected?: Record<string, unknown>, detail?: string }} RunResult */
/** @typedef {import('./matrixTests.js').MatrixBlock} MatrixBlock */
/** @typedef {{ id: string, kind: Kind, run?: (ctx: RunContext) => Promise<RunResult> | RunResult,
 *              matrix?: MatrixBlock[] | ((ctx: RunContext) => MatrixBlock[]),
 *              check?: (rows: Record<string, any>[], ctx: RunContext) => Promise<RunResult> | RunResult,
 *              name?: string, exclusive?: boolean, optIn?: boolean,
 *              phase?: Phase | Phase[], secondary?: boolean }} TestDef */
/** @typedef {'A' | 'B' | 'C' | 'D'} Phase */
/** @typedef {(spec: object, opts: { name: string, maxCells: number }) =>
 *              Promise<{ code: number, rows: Record<string, any>[], stderr?: string }>} MatrixRunner */
/** @typedef {{ id: string, kind: Kind, pass: boolean, metrics: Record<string, unknown>,
 *              expected: Record<string, unknown>, detail: string,
 *              phase?: Phase | Phase[], secondary?: boolean }} Result */
/** @typedef {{ raw: string, relative: boolean, values: number[] }} Seeds */
/** @typedef {{ ids: string[], json: boolean, jsonOut: string | null, gatesOnly: boolean,
 *              config: string | null, seeds: Seeds | null, proposed?: boolean, errors: string[] }} Options */

export const KINDS = Object.freeze(/** @type {Kind[]} */ (['gate', 'target']));
/** New empty registry. */
export function createRegistry() {
  /** @type {Map<string, TestDef>} */
  const tests = new Map();
  return {
    /** @param {TestDef} def */
    test(def) {
      const { id, kind, run, matrix, check } = def ?? /** @type {any} */ ({});
      if (typeof id !== 'string' || !id) throw new Error('test id must be a non-empty string');
      if (tests.has(id)) throw new Error(`duplicate test id ${id}`);
      if (!KINDS.includes(kind))
        throw new Error(`test ${id}: kind must be one of ${KINDS.join(', ')}`);
      checkPhaseFields(def);
      if (matrix === undefined) {
        if (typeof run !== 'function') throw new Error(`test ${id}: run must be a function`);
        tests.set(id, Object.freeze({ ...def }));
        return tests.get(id);
      }
      if (run !== undefined)
        throw new Error(`test ${id}: give either run or matrix + check, not both`);
      if (typeof check !== 'function') throw new Error(`test ${id}: check must be a function`);
      // A function matrix is resolved per run (`resolveMatrix`), e.g. from `ctx.seeds`.
      if (typeof matrix === 'function') tests.set(id, Object.freeze({ ...def }));
      else tests.set(id, Object.freeze({ ...def, matrix: normaliseBlocks(id, matrix) }));
      return tests.get(id);
    },
    list: () => [...tests.values()],
    ids: () => [...tests.keys()],
    /** @param {string} id */
    get: (id) => tests.get(id),
  };
}

/** Process-wide registry that test modules register into. */
export const registry = createRegistry();
/** Register a test in the process-wide registry. @param {TestDef} def */
export const test = (def) => registry.test(def);

/**
 * Validation_Suite entry: parse, select, run, report. Returns the exit code.
 * @param {string[]} argv
 * @param {{ registry?: ReturnType<typeof createRegistry>, out?: (s: string) => void,
 *           err?: (s: string) => void, write?: (path: string, text: string) => Promise<void>,
 *           setup?: (opts: Options) => Promise<void> | void, runMatrix?: MatrixRunner,
 *           promotionCandidates?: (results: Result[]) => string[] | Promise<string[]> }} [deps]
 * @returns {Promise<number>}
 */
export async function main(argv, deps = {}) {
  const reg = deps.registry ?? registry;
  const out = deps.out ?? ((s) => process.stdout.write(`${s}\n`));
  const err = deps.err ?? ((s) => process.stderr.write(`${s}\n`));
  const write =
    deps.write ??
    (async (p, text) => (await mkdir(dirname(p), { recursive: true }), writeFile(p, text)));
  const opts = parseArgs(argv);
  if (opts.errors.length) {
    opts.errors.forEach((e) => err(`validate: ${e}`));
    return 1;
  }
  const { tests, unknown } = selectTests(reg.list(), opts);
  if (unknown.length) {
    err(`validate: unknown test id(s): ${unknown.join(', ')}\nvalid ids: ${reg.ids().join(', ')}`);
    return 1;
  }
  await deps.setup?.(opts);
  const results = await runTests(
    tests,
    { config: opts.config, seeds: opts.seeds, proposed: opts.proposed === true },
    { runMatrix: deps.runMatrix },
  );
  const candidates = (await deps.promotionCandidates?.(results)) ?? [];
  const doc = buildJson(results, { config: opts.config, promotionCandidates: candidates });
  const text = `${JSON.stringify(doc, null, 2)}\n`;
  if (opts.jsonOut) await write(resolve(opts.jsonOut), text);
  if (opts.json) out(text.trimEnd());
  else out(formatTable(results, candidates));
  return exitCode(results);
}
