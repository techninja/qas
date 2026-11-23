#!/usr/bin/env node
/**
 * The `sweep` Check_Stage (Req 22.31–22.33): a 4-cell Matrix_Sweep smoke run.
 *
 * Runs `scene=knallgas preset=baseline,legacy-40a8639 seed=+0,+1 frames=40
 * --no-timing` once with `RAYON_NUM_THREADS=1` and once with the default
 * thread count, and fails on a row count other than 4, a repeated
 * Cell_Coordinates, or CSV/JSONL files that differ between the two runs.
 * Also checks that `--max-cells 3` refuses the 4-cell matrix (exit 1, no
 * output file). Output goes to a temp dir under `.check/sweeps/` that is
 * removed on success.
 * @module scripts/sweep/smoke
 */
import { existsSync, realpathSync } from 'node:fs';
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SWEEPS_DIR } from './parse.js';
import { runSweep } from './run.js';

/** Smoke matrix arguments (4 Matrix_Cells, within the 8-cell limit of Req 22.33). */
export const SMOKE_ARGS = [
  '--matrix',
  'scene=knallgas',
  'preset=baseline,legacy-40a8639',
  'seed=+0,+1',
  'frames=40',
  '--no-timing',
];
/** Expected Matrix_Cell count of the smoke matrix. */
export const SMOKE_CELLS = 4;

/**
 * Problems with one run's rows: wrong count, repeated Cell_Coordinates,
 * rows with a status other than `ok`.
 * @param {string} label
 * @param {Record<string, any>[]} rows
 * @returns {string[]}
 */
export function checkRows(label, rows) {
  const errs = [];
  if (rows.length !== SMOKE_CELLS)
    errs.push(`${label}: ${rows.length} rows, expected ${SMOKE_CELLS}`);
  const seen = new Set();
  for (const r of rows) {
    const key = JSON.stringify(r.coords);
    if (seen.has(key)) errs.push(`${label}: repeated Cell_Coordinates ${key}`);
    seen.add(key);
    if (r.status !== 'ok')
      errs.push(`${label}: cell ${key} status=${r.status} ${r.error ?? ''}`.trim());
  }
  return errs;
}

/**
 * Run the smoke checks.
 * @param {{ log?: (s: string) => void, runSweep?: typeof runSweep }} [deps]
 * @returns {Promise<number>} Exit code.
 */
export async function main(deps = {}) {
  const { log = console.log, runSweep: sweep = runSweep } = deps;
  await mkdir(SWEEPS_DIR, { recursive: true });
  const dir = await mkdtemp(join(SWEEPS_DIR, 'smoke-'));
  /** @type {string[]} */
  const errs = [];
  const date = new Date();
  const one = await sweep(SMOKE_ARGS, {
    name: 'smoke-t1',
    date,
    dir,
    env: { RAYON_NUM_THREADS: '1' },
  });
  const def = await sweep(SMOKE_ARGS, { name: 'smoke-default', date, dir });
  for (const [label, r] of /** @type {const} */ ([
    ['threads=1', one],
    ['threads=default', def],
  ])) {
    if (r.code !== 0) errs.push(`${label}: qas_sim exited ${r.code}\n${r.stderr.trim()}`);
    if (!r.written) errs.push(`${label}: output files not written`);
    if (r.cells !== SMOKE_CELLS)
      errs.push(`${label}: stderr reports ${r.cells} cells, expected ${SMOKE_CELLS}`);
    errs.push(...checkRows(label, r.rows));
  }
  if (one.written && def.written) {
    for (const k of /** @type {const} */ (['csvPath', 'jsonlPath'])) {
      const [a, b] = await Promise.all([readFile(one[k], 'utf8'), readFile(def[k], 'utf8')]);
      if (a !== b)
        errs.push(`${k === 'csvPath' ? 'CSV' : 'JSONL'} differs between 1 and default threads`);
    }
  }
  const cap = await sweep([...SMOKE_ARGS, '--max-cells', '3'], { name: 'smoke-cap', date, dir });
  if (cap.code !== 1) errs.push(`--max-cells 3: exit ${cap.code}, expected 1`);
  if (existsSync(cap.csvPath) || existsSync(cap.jsonlPath))
    errs.push('--max-cells 3: wrote an output file');

  if (errs.length) {
    for (const e of errs) log(`FAIL ${e}`);
    log(`sweep smoke: ${errs.length} problem(s); files kept in ${dir}`);
    return 1;
  }
  await rm(dir, { recursive: true, force: true });
  log(
    `sweep smoke: ok (${SMOKE_CELLS} cells, identical on 1 and default threads; --max-cells 3 refused)`,
  );
  return 0;
}

const invoked =
  process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invoked) process.exitCode = await main();
