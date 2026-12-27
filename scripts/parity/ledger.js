/**
 * Energy-ledger parity (subatomic-expansion task 3.1, design Component 6):
 * the per-frame ledger rows of a layer-on run, bit for bit across the CLI
 * (`qas_sim --ledger` LG lines), the raw Wasm_Build (`wasm_ledger` after
 * each step) and the Sim_Worker (a `ledger` read stamped at each frame).
 *
 * A row is `[frame, ...LEDGER_COLUMNS]`: the frame counter after the step,
 * then the kernel's 18 values. Frames with the layer off, or before the
 * ledger's first frame, have no row on any leg.
 * @module scripts/parity/ledger
 */
import { LEDGER_COLUMNS } from '../../src/sim/simCoreCompCmds.js';
import { sameRows } from './composition.js';

/** f64 per kernel ledger row (`ledger::LEDGER_LEN`). */
export const LEDGER_LEN = LEDGER_COLUMNS.length;

/** A value as Rust's `{:e}` prints it, read back (`inf` is not a JS literal). @param {string} s */
const num = (s) => (s === 'inf' ? Infinity : s === '-inf' ? -Infinity : Number(s));

/** `[frame, ...row]` of each `LG` line, in print order. @param {string} err */
export const cliLedger = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('LG\t'))
    .map((l) => l.split('\t').slice(1).map(num));

/**
 * The rows of one read at `frame` (`wasm_ledger` or the worker's `ledger`):
 * `[[frame, ...row]]`, or none when the read was empty.
 * @param {number} frame @param {ArrayLike<number> | null | undefined} row
 */
export const ledgerRows = (frame, row) => (row?.length ? [[frame, ...Array.from(row)]] : []);

/**
 * The first difference between a leg's ledger rows and the CLI's, or null.
 * @param {number[][]} rows @param {string} cliErr
 */
export function ledgerMismatch(rows, cliErr) {
  const cli = cliLedger(cliErr);
  if (sameRows(rows, cli)) return null;
  const k = rows.findIndex((r, i) => !sameRows([r], cli[i] ? [cli[i]] : []));
  const i = k < 0 ? Math.min(rows.length, cli.length) : k;
  const col = rows[i] && cli[i] ? rows[i].findIndex((x, c) => !sameRows([[x]], [[cli[i][c]]])) : -1;
  const name = col > 0 ? LEDGER_COLUMNS[col - 1] : col === 0 ? 'frame' : 'row';
  return `ledger row ${i} (${rows.length} vs ${cli.length} rows) ${name}: ${rows[i]?.[col]} ≠ CLI ${cli[i]?.[col]}`;
}
