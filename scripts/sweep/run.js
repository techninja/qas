/**
 * Run one Matrix_Sweep through `qas_sim` and collect its rows (Req 22.26).
 * Output goes to `.check/sweeps/<name>-<YYYYMMDDTHHMMSSZ>.{csv,jsonl}`.
 * @module scripts/sweep/run
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import * as defaultCli from '../lib/cli.js';
import { DEFAULT_NAME, outputPaths, parseCellCount, parseJsonl } from './parse.js';

/**
 * @typedef {object} SweepOpts
 * @property {string} [name] - Sweep name (default `matrix`).
 * @property {Date} [date] - Start time used in the file names (default now).
 * @property {string} [dir] - Output directory (default `.check/sweeps/`).
 * @property {NodeJS.ProcessEnv} [env] - Extra child env (e.g. `RAYON_NUM_THREADS`).
 * @property {boolean} [echo] - Copy `qas_sim` stdout/stderr to this process's.
 * @property {{buildCli: () => Promise<unknown>, runSim: typeof defaultCli.runSim}} [cli]
 *   CLI_Harness functions; tests inject a stub to count builds and spawns.
 */

/**
 * @typedef {object} SweepResult
 * @property {number} code - `qas_sim` exit code.
 * @property {number | null} cells - Matrix_Cell count from stderr.
 * @property {Record<string, any>[]} rows - Parsed JSONL rows (`[]` if not written).
 * @property {string} csvPath
 * @property {string} jsonlPath
 * @property {boolean} written - Both output files exist.
 * @property {string} stdout
 * @property {string} stderr
 */

/**
 * Build the CLI once (memoised), then run `qas_sim <args> --matrix-out <prefix>`.
 * @param {string[]} args - Matrix_Sweep arguments without `--matrix-out`.
 * @param {SweepOpts} [opts]
 * @returns {Promise<SweepResult>}
 */
export async function runSweep(args, opts = {}) {
  const { name = DEFAULT_NAME, date = new Date(), dir, env, echo = false, cli = defaultCli } = opts;
  const { prefix, csvPath, jsonlPath } = outputPaths(name, date, dir);
  await mkdir(dirname(prefix), { recursive: true });
  // Clear files left by an earlier run with the same name in the same second.
  await Promise.all([csvPath, jsonlPath].map((p) => rm(p, { force: true })));
  await cli.buildCli();
  const r = await cli.runSim([...args, '--matrix-out', prefix], { env, echo });
  const written = existsSync(csvPath) && existsSync(jsonlPath);
  const rows = written ? parseJsonl(await readFile(jsonlPath, 'utf8')) : [];
  return {
    code: r.code,
    cells: parseCellCount(r.stderr),
    rows,
    csvPath,
    jsonlPath,
    written,
    stdout: r.stdout,
    stderr: r.stderr,
  };
}

/**
 * Write `spec` to `<prefix>.matrix.json` and run it with `--matrix-file`.
 * @param {object} spec - Matrix_Spec (`{name?, blocks: [...]}`), see design Component 10.
 * @param {SweepOpts & {maxCells?: number, threads?: number, noTiming?: boolean}} [opts]
 *   `name` defaults to `spec.name`, then `matrix`.
 * @returns {Promise<SweepResult & {matrixPath: string}>}
 */
export async function runMatrix(spec, opts = {}) {
  const { maxCells, threads, noTiming, ...rest } = opts;
  const name = rest.name ?? /** @type {any} */ (spec.name || DEFAULT_NAME);
  const date = rest.date ?? new Date();
  const { matrixPath } = outputPaths(name, date, rest.dir);
  await mkdir(dirname(matrixPath), { recursive: true });
  await writeFile(matrixPath, `${JSON.stringify(spec, null, 2)}\n`);
  const args = ['--matrix-file', matrixPath];
  if (maxCells !== null && maxCells !== undefined) args.push('--max-cells', String(maxCells));
  if (threads !== null && threads !== undefined) args.push('--threads', String(threads));
  if (noTiming) args.push('--no-timing');
  const r = await runSweep(args, { ...rest, name, date });
  return { ...r, matrixPath };
}
