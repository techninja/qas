/**
 * Validation_Suite harness: build the CLI_Harness once (Req 7.7), run it per
 * test, and turn a non-zero exit into a failed result whose `detail` holds
 * the CLI's stderr (Req 7.6).
 * @module scripts/validate/harness
 */
import { buildCli, createCli, runSim } from '../lib/cli.js';

export { buildCli, createCli, runSim };

/** Longest stderr tail (chars) copied into a failed result's `detail`. */
export const DETAIL_MAX = 4000;

/**
 * @typedef {object} TestResult
 * @property {boolean} pass
 * @property {string} metric
 * @property {string} expected
 * @property {string} [detail]
 */

/**
 * Thrown by `run()` when `qas_sim` exits non-zero. The suite's runner maps it
 * to a failed result via `failedResult`.
 */
export class SimError extends Error {
  /**
   * @param {string[]} args
   * @param {import('../lib/cli.js').SimResult} res
   */
  constructor(args, res) {
    super(`qas_sim ${args.join(' ')} exited with ${res.code}`);
    this.name = 'SimError';
    this.code = res.code;
    this.stderr = res.stderr;
  }
}

/**
 * Keep the end of stderr (panic messages come last).
 * @param {string} stderr
 * @returns {string}
 */
export function stderrDetail(stderr) {
  const s = stderr.trimEnd();
  return s.length > DETAIL_MAX ? `…${s.slice(-DETAIL_MAX)}` : s;
}

/**
 * The failed result for a non-zero `qas_sim` exit.
 * @param {{code: number, stderr: string}} res
 * @param {string} [expected]
 * @returns {TestResult}
 */
export function failedResult(res, expected = '-') {
  return {
    pass: false,
    metric: `qas_sim exit ${res.code}`,
    expected,
    detail: stderrDetail(res.stderr),
  };
}

/**
 * Split `"scene 300 --bath 600"` into argv; arrays pass through.
 * @param {string | string[]} args
 * @returns {string[]}
 */
export function toArgv(args) {
  return Array.isArray(args) ? args : args.trim().split(/\s+/).filter(Boolean);
}

/**
 * Bind the harness helpers to a `{buildCli, runSim}` pair (tests inject one
 * made by `createCli` with a fake spawn).
 * @param {{buildCli: () => Promise<string>, runSim: typeof runSim}} [cli]
 */
export function createHarness(cli = { buildCli, runSim }) {
  /**
   * Build the CLI (memoised), run it, and throw `SimError` on a non-zero exit.
   * @param {string | string[]} args
   * @returns {Promise<{stdout: string, stderr: string}>}
   */
  async function run(args) {
    const argv = toArgv(args);
    await cli.buildCli();
    const res = await cli.runSim(argv);
    if (res.code !== 0) throw new SimError(argv, res);
    return { stdout: res.stdout, stderr: res.stderr };
  }

  /**
   * Run one test case: `check(stdout, stderr)` on success, `failedResult`
   * on a non-zero exit.
   * @param {string | string[]} args
   * @param {(stdout: string, stderr: string) => TestResult} check
   * @param {string} [expected] - Shown in the failed result.
   * @returns {Promise<TestResult>}
   */
  async function runCase(args, check, expected = '-') {
    try {
      const { stdout, stderr } = await run(args);
      return check(stdout, stderr);
    } catch (e) {
      if (e instanceof SimError) return failedResult(e, expected);
      throw e;
    }
  }

  return { buildCli: cli.buildCli, runSim: cli.runSim, run, runCase };
}

const defaultHarness = createHarness();
/** Build-once, throw-on-non-zero run using the default CLI. */
export const run = defaultHarness.run;
/** Run one case with the default CLI; non-zero exit → failed result. */
export const runCase = defaultHarness.runCase;
