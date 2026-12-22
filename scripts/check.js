#!/usr/bin/env node
/**
 * Check_Command (Req 3): builds and tests everything in one non-interactive run.
 *
 * Usage:
 *   npm run check                      # every stage
 *   npm run check -- doctor node       # named stages plus their dependencies
 *   npm run check -- --quick           # Validation_Suite with Gate_Tests only
 *   npm run check -- --timeout 600     # override the 2700-second per-stage timeout
 *
 * Writes `.check/report.json`, appends Target_Test results to
 * `.check/history.json` (promotion candidates, Req 12.11), prints a summary table, and exits non-zero if
 * any stage failed or was skipped.
 * @module scripts/check
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { selectStages } from './check/plan.js';
import {
  appendHistory,
  buildReport,
  printSummary,
  readValidateDoc,
  targetResultsFromValidate,
  writeReport,
} from './check/report.js';
import { runStages, spawnStage } from './check/run.js';
import { parseArgs } from './check/args.js';
export { parseArgs };

/** @typedef {import('./check/run.js').StageDef} StageDef */

/**
 * Cargo stages run inside wasm-kernel/: rustup reads rust-toolchain.toml from
 * the working directory, not from `--manifest-path`.
 */
const KERNEL = 'wasm-kernel';

/** Where the `validate` stage writes the Validation_Suite JSON document. */
export const VALIDATE_JSON = '.check/validate.json';

/**
 * Check_Stages in Req 3.1 order. Every command is single-execution (Req 3.2).
 * The `sweep` stage is the Matrix_Sweep smoke run (`scripts/sweep/smoke.js`).
 * @type {StageDef[]}
 */
export const STAGES = [
  { name: 'doctor', deps: [], cmd: () => ['node', 'scripts/toolchain/doctor.js'] },
  { name: 'wasm', deps: ['doctor'], cmd: () => ['node', 'scripts/build-wasm.js'] },
  {
    name: 'cli',
    deps: ['doctor'],
    cwd: KERNEL,
    cmd: () => ['cargo', 'build', '--release', '--features', 'cli', '--bin', 'qas_sim'],
  },
  {
    name: 'rust-test',
    deps: ['doctor'],
    cwd: KERNEL,
    cmd: () => ['cargo', 'test', '--release', '--features', 'cli'],
  },
  { name: 'spec', deps: ['doctor'], cmd: () => ['node', 'scripts/check/specStage.js'] },
  { name: 'node', deps: ['doctor'], cmd: () => ['node', 'scripts/test.js', 'node'] },
  { name: 'browser', deps: ['wasm'], cmd: () => ['node', 'scripts/test.js', 'browser'] },
  { name: 'sweep', deps: ['cli'], cmd: () => ['node', 'scripts/sweep/smoke.js'] },
  {
    name: 'validate',
    deps: ['cli'],
    cmd: ({ quick } = {}) => [
      'node',
      'scripts/validate.js',
      '--json-out',
      VALIDATE_JSON,
      ...(quick ? ['--gates-only'] : []),
    ],
  },
];

/**
 * Run the Check_Command. Returns the exit code instead of exiting, so tests
 * can call it with a fake spawn.
 * @param {string[]} argv
 * @param {{ spawn?: import('./check/run.js').SpawnStage, log?: (s: string) => void,
 *   error?: (s: string) => void, reportDir?: string, stages?: StageDef[],
 *   validateJson?: string }} [deps]
 * @returns {Promise<number>}
 */
export async function main(argv, deps = {}) {
  const {
    spawn = spawnStage,
    log = console.log,
    error = console.error,
    reportDir,
    stages = STAGES,
    validateJson = VALIDATE_JSON,
  } = deps;
  let args;
  let selected;
  try {
    args = parseArgs(argv);
    selected = selectStages(args.stages, stages);
  } catch (err) {
    error(/** @type {Error} */ (err).message);
    return 1;
  }
  const startedAt = new Date();
  const results = await runStages({
    stages,
    selected,
    opts: { quick: args.quick },
    timeoutMs: args.timeoutMs,
    spawn,
    log,
  });
  const durationS = Math.round((Date.now() - startedAt.getTime()) / 100) / 10;
  const report = buildReport({
    startedAt,
    durationS,
    options: { stages: args.stages, quick: args.quick },
    results,
  });
  const path = writeReport(report, reportDir);
  const validate = results.find((r) => r.name === 'validate');
  const doc = readValidateDoc(validateJson, {
    ran: Boolean(validate && validate.status !== 'skipped'),
    since: startedAt,
  });
  appendHistory(
    { runId: report.startedAt, targetResults: targetResultsFromValidate(doc) },
    reportDir,
  );
  log('');
  printSummary(report, log);
  log(`Report: ${path}`);
  return report.ok ? 0 : 1;
}

const invoked =
  process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invoked) process.exitCode = await main(process.argv.slice(2));
