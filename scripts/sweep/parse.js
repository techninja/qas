/**
 * Pure helpers of the Sweep_Runner: output paths, argument parsing, and
 * Matrix_Row parsing of the CSV and JSONL files written by `qas_sim`
 * (`wasm-kernel/src/bin/qas_sim/matrix/row.rs`). Row parsing lives in
 * `rows.js` and is re-exported here.
 *
 * Row shape: `parseCsv` and `parseJsonl` return the same object shape, so a
 * caller can read either file. Absent values are `null`; `coords` is an
 * array; `bonds`, `formed`, `broken`, and `products` are `{key: count}`
 * objects; `state_hash` stays a 16-hex string (a u64 does not fit a JS
 * number); `spark_fired` is a boolean. CSV rows have no `detail` items
 * (`output`, `atoms`, `bond_list` are JSONL-only).
 * @module scripts/sweep/parse
 */
import { basename, extname, join } from 'node:path';
import { ROOT } from '../toolchain/probe.js';
export { COORD_COLUMNS, parseJsonl, parseCsvRecords, parseProducts, parseCsv } from './rows.js';

/** Output directory of the Sweep_Runner (gitignored via `.check/`). */
export const SWEEPS_DIR = join(ROOT, '.check', 'sweeps');

/** Default sweep name when neither `--name` nor a matrix file is given. */
export const DEFAULT_NAME = 'matrix';

// ── Paths ─────────────────────────────────────────────────────────────────────

/**
 * UTC timestamp `YYYYMMDDTHHMMSSZ`.
 * @param {Date} date
 * @returns {string}
 */
export function timestamp(date) {
  return date
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/[-:]/g, '');
}

/**
 * Output paths of one sweep.
 * @param {string} name
 * @param {Date} [date] - Start time (default now).
 * @param {string} [dir] - Output directory (default `.check/sweeps/`).
 * @returns {{prefix: string, csvPath: string, jsonlPath: string, matrixPath: string}}
 */
export function outputPaths(name, date = new Date(), dir = SWEEPS_DIR) {
  const prefix = join(dir, `${name}-${timestamp(date)}`);
  return {
    prefix,
    csvPath: `${prefix}.csv`,
    jsonlPath: `${prefix}.jsonl`,
    matrixPath: `${prefix}.matrix.json`,
  };
}

/**
 * True for a name that is safe as a single path segment.
 * @param {string} name
 */
export function isValidName(name) {
  return /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(name);
}

/**
 * Sweep name: `--name`, else the matrix file name without extension (unsafe
 * characters replaced by `-`), else `matrix`.
 * @param {{name?: string | null, matrixFile?: string | null}} o
 * @returns {string}
 */
export function sweepName({ name, matrixFile }) {
  if (name) return name;
  if (matrixFile) {
    const stem = basename(matrixFile, extname(matrixFile)).replace(/[^A-Za-z0-9._-]/g, '-');
    const safe = stem.replace(/^[.-]+/, '');
    if (safe) return safe;
  }
  return DEFAULT_NAME;
}

// ── Arguments ─────────────────────────────────────────────────────────────────

/**
 * Split Sweep_Runner arguments: `--name n` is consumed, `--matrix-file f` is
 * noted (and forwarded), everything else is forwarded to `qas_sim`.
 * `--matrix-out` is rejected because the runner sets it.
 * @param {string[]} argv
 * @returns {{name: string, matrixFile: string | null, args: string[], error: string | null}}
 */
export function parseSweepArgs(argv) {
  /** @type {string | null} */
  let name = null;
  /** @type {string | null} */
  let matrixFile = null;
  const args = [];
  const err = (/** @type {string} */ error) => ({ name: DEFAULT_NAME, matrixFile, args, error });
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--name') {
      const v = argv[++i];
      if (!v) return err('sweep: --name needs a value');
      if (!isValidName(v))
        return err(`sweep: --name '${v}' must match [A-Za-z0-9_][A-Za-z0-9._-]*`);
      name = v;
    } else if (a === '--matrix-out' || a.startsWith('--matrix-out=')) {
      return err('sweep: --matrix-out is set by the Sweep_Runner; use --name instead');
    } else {
      if (a === '--matrix-file') matrixFile = argv[i + 1] ?? null;
      args.push(a);
    }
  }
  if (!args.includes('--matrix') && !args.includes('--matrix-file')) {
    return err('sweep: give --matrix <axis>=<values> ... or --matrix-file <path>');
  }
  return { name: sweepName({ name, matrixFile }), matrixFile, args, error: null };
}

/**
 * Matrix_Cell count from the `matrix cells=<n> ...` line on stderr.
 * @param {string} stderr
 * @returns {number | null}
 */
export function parseCellCount(stderr) {
  const m = /^matrix cells=(\d+)/m.exec(stderr);
  return m ? Number(m[1]) : null;
}
