/**
 * Interaction_Log parity (subatomic-expansion task 3.9, Req 12.5, 12.6,
 * 13.4, 13.5): the Particle_Interactions of a layer-on run (ionisation by a
 * charged particle, electron capture, the Unbound_Anion detachment, the
 * guard), bit for bit across the CLI (`qas_sim --events` IX lines), the raw
 * Wasm_Build (`wasm_interact_log` after each step) and the Sim_Worker (an
 * `interactLog` read stamped at each frame).
 *
 * A row is the kernel's `[frame, type, particle, kind, slot, z, q0, b_pm,
 * deposit_kev, bind_kev, secondary, secondary_kev, recoil_kev, medium_kev,
 * flags]` (`INTERACT_COLUMNS`); the IX line names the type
 * (`INTERACT_TYPES`) and prints the reals in the shortest form that reads
 * back to the same f64.
 * @module scripts/parity/interact
 */
import {
  INTERACT_COLUMNS,
  INTERACT_STRIDE,
  INTERACT_TYPES,
} from '../../src/sim/simCoreParticleCmds.js';
import { chunkRows, sameRows } from './rows.js';

/** Rows of a flat `wasm_interact_log` / `interactLog` read. @param {ArrayLike<number>} flat */
export const interactRows = (flat) => chunkRows(flat ?? [], INTERACT_STRIDE);

/** The rows of the `IX` lines, in print order. @param {string} err */
export const cliInteracts = (err) =>
  err
    .split('\n')
    .filter((l) => l.startsWith('IX\t'))
    .map((l) => l.split('\t').slice(1))
    .map((c) => [Number(c[0]), INTERACT_TYPES.indexOf(c[1]), ...c.slice(2).map(Number)]);

/**
 * The first difference between a leg's Interaction_Event rows and the CLI's,
 * or null. @param {number[][]} rows @param {string} cliErr
 */
export function interactMismatch(rows, cliErr) {
  const cli = cliInteracts(cliErr);
  if (sameRows(rows, cli)) return null;
  const k = rows.findIndex((r, i) => !sameRows([r], cli[i] ? [cli[i]] : []));
  const i = k < 0 ? Math.min(rows.length, cli.length) : k;
  const col = rows[i] && cli[i] ? rows[i].findIndex((x, c) => !sameRows([[x]], [[cli[i][c]]])) : -1;
  const name = col >= 0 ? INTERACT_COLUMNS[col] : 'row';
  return `interaction row ${i} (${rows.length} vs ${cli.length} rows) ${name}: ${rows[i]?.[col]} ≠ CLI ${cli[i]?.[col]}`;
}
