#!/usr/bin/env node
/**
 * Sweep_Runner (Req 22.26, 22.27).
 *
 *   npm run sweep -- [--name n] [--matrix-file f] [--matrix a=v ...] [qas_sim flags]
 *
 * Builds the CLI_Harness once, runs one Matrix_Sweep, writes
 * `.check/sweeps/<name>-<YYYYMMDDTHHMMSSZ>.{csv,jsonl}`, prints the cell
 * count and both paths, and exits with the `qas_sim` exit code.
 */
import { relative } from 'node:path';
import { parseSweepArgs } from './sweep/parse.js';
import { runSweep } from './sweep/run.js';

const { name, args, error } = parseSweepArgs(process.argv.slice(2));
if (error) {
  console.error(error);
  process.exit(1);
}

let result;
try {
  result = await runSweep(args, { name, echo: true });
} catch (e) {
  console.error(`sweep: ${/** @type {Error} */ (e).message}`);
  process.exit(1);
}

const rel = (/** @type {string} */ p) => relative(process.cwd(), p) || p;
const { code, cells, rows, csvPath, jsonlPath, written } = result;
console.log(`sweep: ${cells ?? '?'} cells, ${rows.length} rows, exit ${code}`);
if (written) {
  console.log(`  csv   ${rel(csvPath)}`);
  console.log(`  jsonl ${rel(jsonlPath)}`);
} else {
  console.log(`  no output written (expected ${rel(csvPath)}, ${rel(jsonlPath)})`);
}
process.exit(code);
